for (const el of document.querySelectorAll('.prose .math')) {
  if (window.katex) window.katex.render(el.textContent.trim(), el, {
    displayMode: el.classList.contains('block'), output: 'mathml', throwOnError: false, trust: false
  });
}
