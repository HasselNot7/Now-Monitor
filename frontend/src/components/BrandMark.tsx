/** 与标签页同源的波形 N 矢量轮廓：直接内联 path，避免浏览器缓存旧 favicon.svg 导致外链 <use> 空白。 */
export function BrandMark() {
  return (
    <svg className="brand-logo" aria-hidden="true" viewBox="0 0 96 96">
      <path
        d="M16 61h7q2 0 3-3l8-30q1-4 3-1l22 42q2 3 3-1l8-30q1-3 3-3h7"
        fill="none"
        stroke="currentColor"
        strokeWidth="12"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
