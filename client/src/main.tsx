import 'dayjs/locale/zh-cn'
import dayjs from 'dayjs'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { boot, startBackground } from './boot'
import { Crash, ErrorBoundary } from './components/ErrorBoundary'
import './styles.css'

dayjs.locale('zh-cn')

const el = document.getElementById('root')
if (!el) throw new Error('找不到 #root')
const root = createRoot(el)

// 数据读好之前显示的是 index.html 里自带的加载画面
boot().then(
  () => {
    root.render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    )
    startBackground()
  },
  (err) => {
    console.error('打开账本失败', err)
    root.render(<Crash title="账本没打开" error={err} />)
  },
)
