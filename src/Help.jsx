// 小问号：鼠标移上去或手机上点一下，显示一段说明
export default function Help({ text }) {
  return (
    <span className="help" tabIndex={0} role="note" aria-label={text} data-tip={text}>
      ?
    </span>
  )
}
