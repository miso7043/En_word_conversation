import { expressionLessonCategories, lessonCategoryLabels, parseLessonCategory, type LessonCategory } from '../../shared/lesson-category';
export function LessonCategorySelect({ value, onChange, disabled = false, label = '자료 분류', ariaLabel = label }: {
  value: LessonCategory; onChange: (category: LessonCategory) => void; disabled?: boolean; label?: string; ariaLabel?: string;
}) {
  const option = (category: LessonCategory) => <option key={category} value={category}>{lessonCategoryLabels[category]}</option>;
  return <label className="flex flex-wrap items-center gap-2 text-sm">{label}
    <select aria-label={ariaLabel} value={value} disabled={disabled} onChange={event => onChange(parseLessonCategory(event.target.value))}>
      {option('word')}{option('collocation')}
      <optgroup label="Expressions">{expressionLessonCategories.map(option)}</optgroup>
    </select>
  </label>;
}
