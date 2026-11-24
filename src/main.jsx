import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { setBrand, loadBrand } from './brands.js'
import './style.css'
setBrand({})
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
createRoot(document.getElementById('root')).render(<App />)
loadBrand()
