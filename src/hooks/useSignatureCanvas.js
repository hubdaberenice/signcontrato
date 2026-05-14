import { useRef, useEffect, useState, useCallback } from 'react'

export function useSignatureCanvas() {
  const canvasRef  = useRef(null)
  const [hasSignature, setHasSignature] = useState(false)
  const drawing = useRef(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')

    function resize() {
      const rect = canvas.getBoundingClientRect()
      const dpr  = window.devicePixelRatio || 1
      const imageData = hasSignature ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null
      canvas.width  = rect.width  * dpr
      canvas.height = rect.height * dpr
      ctx.scale(dpr, dpr)
      ctx.strokeStyle = '#0f0e0c'
      ctx.lineWidth   = 2.2
      ctx.lineCap     = 'round'
      ctx.lineJoin    = 'round'
      if (imageData) ctx.putImageData(imageData, 0, 0)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    function getPos(e) {
      const rect = canvas.getBoundingClientRect()
      const src  = e.touches ? e.touches[0] : e
      return { x: src.clientX - rect.left, y: src.clientY - rect.top }
    }
    function start(e) { e.preventDefault(); drawing.current = true; const p = getPos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y) }
    function move(e) {
      if (!drawing.current) return
      e.preventDefault()
      const p = getPos(e)
      ctx.lineTo(p.x, p.y); ctx.stroke()
      setHasSignature(true)
    }
    function end() { drawing.current = false }

    canvas.addEventListener('mousedown',  start)
    canvas.addEventListener('mousemove',  move)
    canvas.addEventListener('mouseup',    end)
    canvas.addEventListener('touchstart', start, { passive: false })
    canvas.addEventListener('touchmove',  move,  { passive: false })
    canvas.addEventListener('touchend',   end)

    return () => {
      ro.disconnect()
      canvas.removeEventListener('mousedown',  start)
      canvas.removeEventListener('mousemove',  move)
      canvas.removeEventListener('mouseup',    end)
      canvas.removeEventListener('touchstart', start)
      canvas.removeEventListener('touchmove',  move)
      canvas.removeEventListener('touchend',   end)
    }
  }, [])

  const clear = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    setHasSignature(false)
  }, [])

  const toBase64 = useCallback(() => {
    return canvasRef.current?.toDataURL('image/png') ?? null
  }, [])

  return { canvasRef, hasSignature, clear, toBase64 }
}
