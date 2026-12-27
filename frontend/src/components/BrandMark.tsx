/** 与标签页共用矢量轮廓，管理页底色跟随用户的强调色。 */
export function BrandMark() {
  return <svg className="brand-logo" aria-hidden="true" viewBox="0 0 96 96">
    <use href={import.meta.env.BASE_URL + "favicon.svg#wave"}/>
  </svg>;
}
