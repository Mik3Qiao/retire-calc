// 同时带中英文的报错（报错在组件外面产生，那时还不知道用户选了哪种语言）
export class BiError extends Error {
  constructor(zh, en) {
    super(zh)
    this.zh = zh
    this.en = en
  }
}
