"""실제 Podman/DB를 건드리지 않는 배포 제어 흐름 검증."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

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
        (self.app / 'config').mkdir()
        (self.app / '.env').write_text('PRIVATE=value')
        (self.app / 'compose.yaml').write_text('services: {}')
        (self.app / 'seed/server.json').write_text('{}')
        self.args = SimpleNamespace(app_dir=str(self.app), revision='abc123', db_compatible=True,
                                    internal_health='http://localhost/health', public_health='https://example.test/health')
        self.previous = {'Image': 'sha256:previous', 'State': {'Running': True},
                         'Config': {'Env': ['PUBLIC_ORIGIN=https://example.test', 'ENABLE_IMPORT=1', 'SECRET=a=b']}}
        for name, replacement in (
            ('__file__', str(self.source / 'scripts/deploy.py')),
            ('run', unittest.mock.Mock(return_value='')),
            ('inspect', unittest.mock.Mock(side_effect=lambda name: self.previous if name == 'wordStudy_' else {'Id': 'db-original'})),
            ('inspect_image', unittest.mock.Mock(return_value='sha256:previous')),
            ('wait_health', unittest.mock.Mock()),
        ):
            context = patch.object(m, name, replacement)
            context.start()
            self.addCleanup(context.stop)
        context = patch.object(m.subprocess, 'run')
        context.start()
        self.addCleanup(context.stop)

    def test_success_preserves_runtime_environment_and_db(self):
        def build_check(*args, **kwargs):
            if args[:2] == ('podman', 'build'):
                self.assertTrue((Path(args[-1]) / 'seed/server.json').exists())
        m.run.side_effect = build_check
        m.deploy(self.args)
        import json
        active = json.loads((self.app / 'compose.deploy.json').read_text())
        self.assertEqual(active['services']['app']['environment']['SECRET'], 'a=b')
        self.assertFalse((self.source / 'seed/server.json').exists())
        self.assertEqual((self.app / '.env').read_text(), 'PRIVATE=value')
        commands = [call.args for call in m.run.call_args_list]
        self.assertTrue(any('--no-deps' in command and command[-1] == 'app' for command in commands))
        self.assertFalse(any('down' in command for command in commands))
        self.assertEqual((self.app / 'compose.deploy.json').stat().st_mode & 0o777, 0o600)

    def test_failed_health_restores_previous_image(self):
        m.wait_health.side_effect = [None, RuntimeError('new unhealthy'), None]
        with self.assertRaisesRegex(RuntimeError, 'new unhealthy'):
            m.deploy(self.args)
        self.assertIn('sha256:previous', (self.app / 'compose.deploy.json').read_text())
        self.assertEqual(m.wait_health.call_count, 3)

    def test_failed_build_does_not_replace_app(self):
        def command(*args, **kwargs):
            if args[:2] == ('podman', 'build'):
                raise RuntimeError('build failed')
        m.run.side_effect = command
        with self.assertRaisesRegex(RuntimeError, 'build failed'):
            m.deploy(self.args)
        self.assertFalse((self.app / 'compose.deploy.json').exists())

    def test_backup_failure_does_not_replace_app(self):
        m.subprocess.run.side_effect = RuntimeError('backup failed')
        with self.assertRaisesRegex(RuntimeError, 'backup failed'):
            m.deploy(self.args)
        self.assertFalse((self.app / 'compose.deploy.json').exists())
        self.assertFalse(any('build' in call.args for call in m.run.call_args_list))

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
            m.deploy(self.args)


    def test_existing_override_restored_on_failure(self):
        old = b'{"services":{"app":{"image":"previous-tag"}}}\n'
        (self.app / 'compose.deploy.json').write_bytes(old)
        m.wait_health.side_effect = [None, RuntimeError('unhealthy'), None]
        with self.assertRaises(RuntimeError):
            m.deploy(self.args)
        self.assertEqual((self.app / 'compose.deploy.json').read_bytes(), old)


if __name__ == '__main__':
    unittest.main()
