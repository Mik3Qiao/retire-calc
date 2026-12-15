import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import Backtest from './Backtest.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Backtest />
  </StrictMode>,
)
