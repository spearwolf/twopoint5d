/**
 * Leans every element of the page with a `data-lean` after the mouse: writes where it is on the element
 * into `--lean-x` and `--lean-y`, from -1 at the left and top edge to 1 at the right and bottom, and takes
 * them away as it leaves. The parallax itself, and that reduced motion has none, is in `landing.css`. A
 * finger does not hover, so it leans nothing.
 */
export function leanAfterMouse(): void {
  for (const element of document.querySelectorAll<HTMLElement>('[data-lean]')) {
    element.addEventListener('pointermove', ({clientX, clientY, pointerType}) => {
      if (pointerType === 'touch') return;
      const {left, top, width, height} = element.getBoundingClientRect();
      element.style.setProperty('--lean-x', String((2 * (clientX - left)) / width - 1));
      element.style.setProperty('--lean-y', String((2 * (clientY - top)) / height - 1));
    });
    element.addEventListener('pointerleave', () => {
      element.style.removeProperty('--lean-x');
      element.style.removeProperty('--lean-y');
    });
  }
}
