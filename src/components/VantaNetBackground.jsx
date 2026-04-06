import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

/** Canvas clear color — keep aligned with `.bg-animation` in App.css (`#f4f4f5`). */
const NET_BACKGROUND_COLOR = 0xf4f4f5

/** Lines + node spheres — dark gray (`#3f3f46`). */
const NET_ACCENT_COLOR = 0x3f3f46

/**
 * Vanta 0.5.x expects older Three.js enum names on the object passed in.
 */
function getThreeForVanta() {
  const three = { ...THREE }
  if (!three.PlaneBufferGeometry && three.PlaneGeometry) {
    three.PlaneBufferGeometry = three.PlaneGeometry
  }
  if (three.VertexColors === undefined) {
    three.VertexColors = true
  }
  return three
}

/**
 * [Vanta.js NET](https://www.vantajs.com/?effect=net)
 */
export function VantaNetBackground() {
  const elRef = useRef(null)
  const instanceRef = useRef(null)
  const [reduceMotion, setReduceMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduceMotion(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (reduceMotion || !elRef.current) return undefined

    let cancelled = false

    const three = getThreeForVanta()
    window.THREE = three

    const load = async () => {
      await import('vanta/dist/vanta.net.min.js')
      if (cancelled || !elRef.current) return

      const initNet = window.VANTA?.NET
      if (typeof initNet !== 'function') {
        console.warn('[Vanta] VANTA.NET is not available')
        return
      }

      try {
        const instance = initNet({
          el: elRef.current,
          THREE: three,
          forceAnimate: true,
          mouseControls: true,
          touchControls: true,
          gyroControls: false,
          minHeight: 200,
          minWidth: 200,
          scale: 1,
          scaleMobile: 0.85,
          backgroundColor: NET_BACKGROUND_COLOR,
          color: NET_ACCENT_COLOR,
          points: 10,
          maxDistance: 22,
          spacing: 16,
          showDots: true,
        })
        instanceRef.current = instance
      } catch (err) {
        console.warn('[Vanta] net init failed', err)
        return
      }

      if (cancelled && instanceRef.current) {
        safeDestroy(instanceRef.current)
        instanceRef.current = null
      }
    }

    const frame = requestAnimationFrame(() => {
      load()
    })

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      if (instanceRef.current) {
        safeDestroy(instanceRef.current)
        instanceRef.current = null
      }
    }
  }, [reduceMotion])

  if (reduceMotion) {
    return <div aria-hidden="true" className="bg-animation bg-animation-static" />
  }

  return <div ref={elRef} aria-hidden="true" className="bg-animation vanta-root" />
}

function safeDestroy(vantaInstance) {
  try {
    vantaInstance.destroy()
  } catch {
    /* partial init / Strict Mode */
  }
}
