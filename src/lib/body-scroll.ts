// Called only from client effects. Shared locks keep nested overlays coordinated.
let lockCount = 0;
let previousOverflow = "";

export function lockBodyScroll() {
  if (lockCount++ === 0) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--lockCount === 0) document.body.style.overflow = previousOverflow;
  };
}
