import { createContext, useContext, useEffect, useMemo, useState } from 'react'

// 中英文切换。默认中文；选过的语言只存在这个人自己的浏览器里（localStorage），换页面也保持。
// 用法：const { t, lang } = useLang();  t('中文', 'English')

const KEY = 'retire-calc-lang'
const LangContext = createContext({ lang: 'zh', setLang: () => {}, t: (zh) => zh })

function initialLang() {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

// initial：测试时直接指定语言
export function LangProvider({ children, initial }) {
  const [lang, setLangState] = useState(initial ?? initialLang)

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'
  }, [lang])

  const value = useMemo(() => {
    const setLang = (l) => {
      setLangState(l)
      try {
        localStorage.setItem(KEY, l)
      } catch {
        // 隐私模式等存不了，就只在这一页有效
      }
    }
    const t = (zh, en) => (lang === 'en' ? en : zh)
    return { lang, setLang, t }
  }, [lang])

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export const useLang = () => useContext(LangContext)

// 报错按当前语言显示：BiError 自带中英文；连不上网单独翻译
export const errText = (e, t) => (e?.zh ? t(e.zh, e.en) : e?.message === 'Failed to fetch' ? t('连不上行情服务，请稍后再试', "Can't reach the market data service. Try again later.") : e?.message)
