/** A menu entry or a column name that ends in "...", as the title or the label it names */
export default function withoutEllipsis(text: string): string {
  return text.replace(/(\.{3}|…)$/, '').trimEnd();
}
