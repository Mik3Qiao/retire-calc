import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import Backtest from './Backtest.jsx'
import { LangProvider } from '../i18n.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LangProvider>
      <Backtest />
    </LangProvider>
  </StrictMode>,
)
