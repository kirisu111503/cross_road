import { BrowserRouter, Routes, Route } from 'react-router-dom'
import './App.css'
import Homepage from './objects/HomePage'
import AboutGame from './objects/AboutGame'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Homepage />}>
          <Route path="about-game" element={<AboutGame />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
