import { lessonCategories, parseLessonCategory, type LessonCategory } from '../../shared/lesson-category';
export function LessonCategorySelect({ value, onChange, disabled = false }: {
  value: LessonCategory; onChange: (category: LessonCategory) => void; disabled?: boolean;
}) {
  return <label className="flex flex-wrap items-center gap-2 text-sm">자료 분류
    <select aria-label="자료 분류" value={value} disabled={disabled} onChange={event => onChange(parseLessonCategory(event.target.value))}>
      {lessonCategories.map(category => <option key={category} value={category}>{category}</option>)}
    </select>
  </label>;
}
