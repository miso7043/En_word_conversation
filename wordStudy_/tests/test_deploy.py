"""실제 DB를 건드리지 않는 파일 릴리스·고정 이미지·복구 검증."""
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

SPEC = importlib.util.spec_from_file_location('deployment', Path(__file__).resolve().parents[1] / 'scripts/deploy.py')
m = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(m)


class DeploymentTest(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.app, self.source = root / 'app', root / 'release'
        for directory in (self.app, self.source):
            directory.mkdir()
            (directory / 'seed').mkdir()
            (directory / 'drizzle').mkdir()
        (self.source / 'package.json').write_text('{"name":"fixture","scripts":{"build":"fixture"}}')
        (self.source / 'dependency-package.json').write_text('{"name":"fixture"}')
        (self.source / 'package-lock.json').write_text('{}')
        (self.source / 'Containerfile.environment').write_text('FROM fixture')
        (self.app / 'config').mkdir()
        (self.app / '.env').write_text('PRIVATE=value')
        (self.app / 'compose.yaml').write_text('services: {}')
        (self.app / 'compose.sh').write_text('# fixture')
        (self.app / 'seed/server.json').write_text('{}')
        self.args = SimpleNamespace(app_dir=str(self.app), revision='abc123', db_compatible=True,
                                    internal_health='http://localhost/health', public_health='https://example.test/health')
        self.previous = {'Image': 'sha256:previous', 'State': {'Running': True},
                         'Config': {'Env': ['PUBLIC_ORIGIN=https://example.test', 'ENABLE_IMPORT=1', 'SECRET=a=b']}}
        self.release = self.app / 'file-releases/abc123-fixture'
        self.running = {**self.previous, 'Image': 'sha256:runtime',
                        'Config': {**self.previous['Config'], 'Labels': {'org.opencontainers.image.revision': 'abc123'}},
                        'Mounts': [{'Source': str(self.release), 'Destination': '/app', 'RW': False}]}
        self.app_inspections = 0
        def inspect(name):
            if name != 'wordStudy_':
                return {'Id': 'db-original'}
            self.app_inspections += 1
            return self.previous if self.app_inspections == 1 else self.running
        for name, replacement in (
            ('__file__', str(self.source / 'scripts/deploy.py')),
            ('run', Mock(return_value='')),
            ('inspect', Mock(side_effect=inspect)),
            ('inspect_image', Mock(return_value='sha256:runtime')),
            ('wait_health', Mock()),
            ('ensure_environments', Mock(return_value=('key', {'builder': 'sha256:builder', 'runtime': 'sha256:runtime'}, []))),
            ('build_release', Mock(return_value=self.release)),
            ('verify_release', Mock()),
            ('preservation_snapshot', Mock(return_value={'fixture': 'same'})),
        ):
            context = patch.object(m, name, replacement)
            context.start()
            self.addCleanup(context.stop)
        context = patch.object(m.subprocess, 'run')
        context.start()
        self.addCleanup(context.stop)

    def test_success_preserves_environment_and_db_uses_read_only_release(self):
        m.deploy(self.args)
        active = json.loads((self.app / 'compose.deploy.json').read_text())['services']['app']
        self.assertEqual(active['environment']['SECRET'], 'a=b')
        self.assertEqual(active['image'], 'sha256:runtime')
        mounts = {mount['target']: mount for mount in active['volumes']}
        self.assertEqual(mounts['/app']['source'], str(self.release))
        self.assertEqual(mounts['/app/seed']['source'], str(self.app / 'seed'))
        self.assertTrue(all(mount['read_only'] for mount in mounts.values()))
        self.assertEqual(active['labels']['org.opencontainers.image.revision'], 'abc123')
        self.assertEqual((self.app / '.env').read_text(), 'PRIVATE=value')
        commands = [call.args for call in m.run.call_args_list]
        self.assertTrue(any(command[:2] == ('sh', './compose.sh') and '--no-deps' in command and command[-1] == 'app' for command in commands))
        self.assertFalse(any('down' in command or 'build' in command for command in commands))
        self.assertEqual((self.app / 'compose.deploy.json').stat().st_mode & 0o777, 0o600)
        result = json.loads(next((self.app / 'deploy-records').glob('*/result.json')).read_text())
        self.assertEqual(result['images_created'], [])
        self.assertEqual(result['release'], str(self.release))

    def test_failed_health_restores_legacy_image(self):
        m.wait_health.side_effect = [None, RuntimeError('new unhealthy'), None]
        with self.assertRaisesRegex(RuntimeError, 'new unhealthy'):
            m.deploy(self.args)
        active = json.loads((self.app / 'compose.deploy.json').read_text())['services']['app']
        self.assertEqual(active['image'], 'sha256:previous')
        self.assertNotIn('volumes', active)
        self.assertEqual(m.wait_health.call_count, 3)

    def test_failed_build_does_not_replace_app(self):
        m.build_release.side_effect = RuntimeError('build failed')
        with self.assertRaisesRegex(RuntimeError, 'build failed'):
            m.deploy(self.args)
        self.assertFalse((self.app / 'compose.deploy.json').exists())
        self.assertFalse(any('up' in call.args for call in m.run.call_args_list))

    def seed_four_deployments(self):
        record = self.app / 'deploy-records/prior'
        record.mkdir(parents=True)
        (record / 'result.json').write_text(json.dumps({'deployment_number': 4}))

    def test_runtime_readiness_failure_keeps_previous_app(self):
        self.seed_four_deployments()
        m.verify_release.side_effect = RuntimeError('readiness failed')
        with self.assertRaisesRegex(RuntimeError, 'readiness failed'):
            m.deploy(self.args)
        self.assertFalse((self.app / 'compose.deploy.json').exists())
        self.assertFalse(any('up' in call.args for call in m.run.call_args_list))

    def test_no_data_backup_and_normal_deployment_skips_full_checks(self):
        m.deploy(self.args)
        m.subprocess.run.assert_not_called()
        m.verify_release.assert_not_called()
        m.preservation_snapshot.assert_not_called()
        self.assertFalse(m.build_release.call_args.kwargs['full_verify'])
        record = next((self.app / 'deploy-records').glob('*/result.json'))
        result = json.loads(record.read_text())
        self.assertEqual(result['deployment_number'], 1)
        self.assertFalse(result['data_backup'])
        self.assertFalse(result['full_verification'])
        self.assertFalse(list(self.app.rglob('database.dump')))
        self.assertFalse(list(self.app.rglob('settings.tar.gz')))

    def test_fifth_and_tenth_successful_deployments_run_full_checks(self):
        for number in range(1, 11):
            self.args.revision = f'revision-{number}'
            self.running['Config']['Labels']['org.opencontainers.image.revision'] = self.args.revision
            self.app_inspections = 0
            m.deploy(self.args)
            self.assertEqual(m.build_release.call_args.kwargs['full_verify'], number % 5 == 0)
            self.assertEqual(m.verify_release.call_count, number // 5)
            self.assertEqual(m.preservation_snapshot.call_count, (number // 5) * 2)
        m.subprocess.run.assert_not_called()

    def test_failed_fifth_verification_rolls_back_and_keeps_number(self):
        self.seed_four_deployments()
        m.preservation_snapshot.side_effect = [{'fixture': 'before'}, {'fixture': 'after'}]
        with self.assertRaisesRegex(RuntimeError, '보존 검사'):
            m.deploy(self.args)
        self.assertEqual(m.next_deployment_number(self.app), 5)
        self.assertIn('sha256:previous', (self.app / 'compose.deploy.json').read_text())

    def test_corrupt_sequence_does_not_reset_cadence(self):
        self.seed_four_deployments()
        record = self.app / 'deploy-records/prior/result.json'
        record.write_text('{invalid')
        with self.assertRaises(json.JSONDecodeError):
            m.deploy(self.args)
        m.build_release.assert_not_called()

    def test_failed_rollback_reports_error(self):
        m.wait_health.side_effect = [None, RuntimeError('new unhealthy'), RuntimeError('rollback unhealthy')]
        with self.assertRaisesRegex(RuntimeError, 'rollback unhealthy'):
            m.deploy(self.args)
        self.assertIn('sha256:previous', (self.app / 'compose.deploy.json').read_text())

    def test_requires_db_compatibility(self):
        self.args.db_compatible = False
        with self.assertRaisesRegex(RuntimeError, 'db-compatible'):
            m.deploy(self.args)
        m.run.assert_not_called()

    def test_changed_migration_blocks_replacement(self):
        (self.app / 'drizzle/0001.sql').write_text('old')
        (self.source / 'drizzle/0001.sql').write_text('changed')
        with self.assertRaisesRegex(RuntimeError, '마이그레이션'):
            m.deploy(self.args)
        self.assertFalse((self.app / 'compose.deploy.json').exists())

    def test_migrations_are_compared_with_current_file_release(self):
        current = self.app / 'file-releases/old'
        (current / 'drizzle').mkdir(parents=True)
        (current / 'drizzle/0002.sql').write_text('old')
        self.previous['Mounts'] = [{'Source': str(current), 'Destination': '/app'}]
        (self.source / 'drizzle/0002.sql').write_text('changed')
        with self.assertRaisesRegex(RuntimeError, '마이그레이션'):
            m.deploy(self.args)
        m.ensure_environments.assert_not_called()

    def test_stale_dependency_manifest_blocks_before_backup(self):
        (self.source / 'dependency-package.json').write_text('{"name":"stale"}')
        with self.assertRaisesRegex(RuntimeError, '매니페스트'):
            m.deploy(self.args)
        m.subprocess.run.assert_not_called()
        m.run.assert_not_called()

    def test_install_script_and_npmrc_require_review(self):
        (self.source / 'package.json').write_text('{"name":"fixture","scripts":{"prepare":"node helper.mjs"}}')
        with self.assertRaisesRegex(RuntimeError, 'lifecycle'):
            m.deploy(self.args)
        (self.source / 'package.json').write_text('{"name":"fixture","scripts":{"test":"changed"}}')
        m.validate_dependencies(self.source)
        (self.source / '.npmrc').write_text('ignore-scripts=true')
        with self.assertRaisesRegex(RuntimeError, 'npm'):
            m.validate_dependencies(self.source)

    def test_existing_file_release_mounts_restored_before_rollback_starts(self):
        old = json.dumps({'services': {'app': {'image': 'old-tag', 'environment': {'SECRET': 'a=b'},
            'volumes': [{'source': '/previous/release', 'target': '/app', 'read_only': True}],
            'tmpfs': ['/app/.next/cache:rw,mode=1777'],
            'labels': {'org.opencontainers.image.revision': 'old'}}}}).encode()
        (self.app / 'compose.deploy.json').write_bytes(old)
        observed = []
        def command(*args, **kwargs):
            if args[:2] == ('sh', './compose.sh'):
                observed.append(json.loads((self.app / 'compose.deploy.json').read_text()))
        m.run.side_effect = command
        m.wait_health.side_effect = [None, RuntimeError('unhealthy'), None]
        with self.assertRaisesRegex(RuntimeError, 'unhealthy'):
            m.deploy(self.args)
        rollback = observed[1]['services']['app']
        self.assertEqual(rollback['volumes'][0]['source'], '/previous/release')
        self.assertEqual(rollback['image'], 'sha256:previous')
        self.assertEqual(rollback['labels']['org.opencontainers.image.revision'], 'old')
        self.assertEqual((self.app / 'compose.deploy.json').read_bytes(), old)

    def test_wrong_running_mount_or_revision_triggers_rollback(self):
        self.running['Mounts'][0]['RW'] = True
        with self.assertRaisesRegex(RuntimeError, '마운트'):
            m.deploy(self.args)
        self.assertIn('sha256:previous', (self.app / 'compose.deploy.json').read_text())


class EnvironmentTest(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.source = Path(self.temp.name)
        for name in m.ENVIRONMENT_FILES:
            (self.source / name).write_text('fixture-' + name)

    def test_code_changes_keep_key_but_dependencies_and_recipe_change_it(self):
        original = m.environment_key(self.source)
        (self.source / 'src').mkdir()
        (self.source / 'src/component.tsx').write_text('updated')
        (self.source / 'package.json').write_text('{"scripts":{"verify":"changed"}}')
        self.assertEqual(m.environment_key(self.source), original)
        for name in m.ENVIRONMENT_FILES:
            before = (self.source / name).read_text()
            (self.source / name).write_text(before + 'changed')
            self.assertNotEqual(m.environment_key(self.source), original)
            (self.source / name).write_text(before)

    def exercise_environments(self, exists):
        key = m.environment_key(self.source)
        metadata = json.dumps([{'Id': 'sha256:fixed', 'Config': {'Labels': {'io.wordstudy.environment': key}}}])
        def command(*args, **kwargs):
            if args[:2] == ('podman', 'build'):
                self.assertEqual({p.name for p in Path(args[-1]).iterdir()}, set(m.ENVIRONMENT_FILES))
            return metadata
        with patch.object(m, 'image_exists', return_value=exists), patch.object(m, 'run', side_effect=command) as run:
            result = m.ensure_environments(self.source)
        return result, [call.args for call in run.call_args_list]

    def test_existing_images_are_reused_without_any_build(self):
        (_, images, created), commands = self.exercise_environments(True)
        self.assertEqual(images['runtime'], 'sha256:fixed')
        self.assertEqual(created, [])
        self.assertFalse(any(command[:2] == ('podman', 'build') for command in commands))

    def test_missing_images_build_once_from_dependency_files_only(self):
        (_, _, created), commands = self.exercise_environments(False)
        self.assertEqual(created, ['builder', 'runtime'])
        self.assertEqual(sum(command[:2] == ('podman', 'build') for command in commands), 2)

    def test_unexpected_image_label_blocks_deployment(self):
        with patch.object(m, 'image_exists', return_value=True), patch.object(m, 'run', return_value='[{"Config":{}}]'):
            with self.assertRaisesRegex(RuntimeError, '식별자'):
                m.ensure_environments(self.source)


class FileReleaseTest(unittest.TestCase):
    def test_build_uses_offline_container_and_shared_cache_packages_only_runtime_files(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            source, app = root / 'source', root / 'app'
            source.mkdir(); app.mkdir()
            for name in ('package.json', 'next.config.mjs', 'tsconfig.json'):
                (source / name).write_text('{}')
            for name in ('src', 'server', 'scripts'):
                (source / name).mkdir()
            for name in m.ADMIN_SCRIPTS:
                (source / 'scripts' / name).write_text('fixture')
            (source / '.env').write_text('secret')
            (source / 'seed').mkdir()
            (source / 'seed/local.json').write_text('private')
            (source / 'src/fixture.ts').write_text('fixture')
            def build(*args, **kwargs):
                self.assertEqual(args[:2], ('podman', 'run'))
                self.assertIn('none', args)
                workspace = Path(next(value[:-len(':/app:rw')] for value in args if value.endswith(':/app:rw')))
                self.assertFalse((workspace / '.env').exists())
                self.assertFalse((workspace / 'seed').exists())
                self.assertTrue((workspace / 'node_modules').is_symlink())
                (workspace / '.next/BUILD_ID').write_text('fixture')
                (workspace / '.next/cache/large-cache').write_text('exclude')
                (workspace / '.next/server/app/cache').mkdir(parents=True)
                (workspace / '.next/server/app/cache/page.js').write_text('keep route')
            with patch.object(m, 'run', side_effect=build):
                release = m.build_release(source, app, 'abc123', 'stamp', '', 'key', 'sha256:builder')
            self.assertTrue((release / '.next/BUILD_ID').is_file())
            self.assertFalse((release / '.next/cache/large-cache').exists())
            self.assertTrue((release / '.next/server/app/cache/page.js').is_file())
            self.assertFalse((release / '.env').exists())
            self.assertFalse((release / 'scripts/deploy.py').exists())
            self.assertEqual(list((release / 'seed').iterdir()), [])
            self.assertTrue((release / 'node_modules').is_symlink())
            self.assertEqual((release / 'src/fixture.ts').stat().st_mode & 0o777, 0o644)
            self.assertEqual(json.loads((release / 'release.json').read_text())['revision'], 'abc123')
            with patch.object(m, 'run') as run:
                with self.assertRaisesRegex(RuntimeError, '이미 존재'):
                    m.build_release(source, app, 'abc123', 'stamp', '', 'key', 'sha256:builder')
                run.assert_not_called()

    def test_failed_compile_leaves_no_new_release(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            source, app = root / 'source', root / 'app'
            source.mkdir(); app.mkdir()
            with patch.object(m, 'run', side_effect=RuntimeError('compile failed')):
                with self.assertRaisesRegex(RuntimeError, 'compile failed'):
                    m.build_release(source, app, 'abc123', 'stamp', '', 'key', 'builder')
            self.assertEqual(list((app / 'file-releases').iterdir()), [])



class VerificationPolicyTest(unittest.TestCase):
    def test_compile_always_runs_but_regressions_only_on_full_verification(self):
        normal = m.build_command(False)
        full = m.build_command(True)
        for command in (normal, full):
            self.assertIn('dependency-manifest.mjs --check', command)
            self.assertTrue(command.endswith('npm run build'))
        self.assertNotIn('npm run verify', normal)
        for check in ('npm run verify &&', 'npm run verify:highlight', 'npm run verify:dashboard'):
            self.assertIn(check, full)

    def test_preservation_snapshot_detects_files_counts_and_db_mounts(self):
        with TemporaryDirectory() as temporary:
            app = Path(temporary)
            (app / 'seed').mkdir()
            (app / 'seed/fixture.json').write_text('original')
            database = {'Id': 'db', 'Mounts': [{'Name': 'volume'}]}
            with patch.object(m, 'inspect', return_value=database), patch.object(m, 'run', side_effect=['query', 'table|1'] * 3):
                first = m.preservation_snapshot(app)
                self.assertIn("tablename NOT IN ('words','collocation','idiom','proverb','lesson_ids','materials','lessons')",m.run.call_args_list[0].args[-1])
                self.assertIn("SELECT 'public.lessons',count(*)",m.run.call_args_list[1].args[-1])
                self.assertIn("SELECT 'public.lesson_ids',count(*)",m.run.call_args_list[1].args[-1])
                (app / 'seed/fixture.json').write_text('changed')
                self.assertNotEqual(first, m.preservation_snapshot(app))
                database['Mounts'] = [{'Name': 'other-volume'}]
                self.assertNotEqual(first['database_mounts'], m.preservation_snapshot(app)['database_mounts'])


class LogicalStoragePreservationTest(unittest.TestCase):
    def snapshot(self, counts):
        return {'files': {'seed': 'same'}, 'database_id': 'same', 'database_mounts': ['same'], 'table_counts': counts}

    def test_logical_rows_and_all_other_protected_state_must_match(self):
        before = self.snapshot('public.lessons|289\npublic.lesson_ids|289\npublic.learning_events|1462\n')
        after = self.snapshot('public.learning_events|1462\npublic.lesson_ids|289\npublic.lessons|289\n')
        self.assertTrue(m.preservation_matches(before, after))
        for counts in ('public.lessons|288\npublic.lesson_ids|289\npublic.learning_events|1462\n',
                       'public.lessons|289\npublic.lesson_ids|289\n',
                       'public.lessons|289\npublic.lesson_ids|289\npublic.learning_events|1461\n',
                       'public.lessons|289\npublic.lesson_ids|289\npublic.learning_events|1462\npublic.unexpected|0\n',
                       'public.lessons|289\npublic.lesson_ids|invalid\npublic.learning_events|1462\n'):
            self.assertFalse(m.preservation_matches(before, self.snapshot(counts)))
        for key in ('files', 'database_id', 'database_mounts'):
            self.assertFalse(m.preservation_matches(before, {**after, key: 'changed'}))


if __name__ == '__main__':
    unittest.main()
