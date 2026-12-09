const target = document.querySelector<HTMLElement>('.home-mark-target')
const mark = target?.querySelector<HTMLElement>('.home-mark')

if (target && mark) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const rest = parseFloat(getComputedStyle(mark).rotate)
  let animation: Animation | undefined

  function rotate(from: number, to: number) {
    return [{ rotate: `${from}deg` }, { rotate: `${to}deg` }]
  }

  target.addEventListener('pointerenter', (event) => {
    if (reducedMotion.matches || event.pointerType === 'touch') return
    const angle = parseFloat(getComputedStyle(mark).rotate)
    animation?.cancel()
    animation = mark.animate(rotate(angle, angle + 360), { duration: 1050, iterations: Infinity })
  })

  target.addEventListener('pointerleave', () => {
    if (!animation || reducedMotion.matches) return
    const angle = parseFloat(getComputedStyle(mark).rotate)
    const nearestRest = rest + Math.round((angle - rest) / 360) * 360
    animation.cancel()
    animation = mark.animate(rotate(angle, nearestRest), { duration: 280, easing: 'ease-out' })
  })

  reducedMotion.addEventListener('change', () => {
    animation?.cancel()
    animation = undefined
  })
}
