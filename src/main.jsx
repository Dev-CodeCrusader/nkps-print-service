import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { currentBrand, applyBrand } from './brands.js'
import './style.css'
applyBrand(currentBrand())
createRoot(document.getElementById('root')).render(<App />)
