// A chapter link opens a focused view. The homepage remains a continuous scroll story.
(() => {
  const main = document.querySelector('main');
  const footer = document.querySelector('.site-footer');
  const chapters = new Map(Array.from(document.querySelectorAll('#navigation a'), link => [
    link.hash, document.getElementById(link.hash.slice(1)),
  ]));

  function showLocation(focusHeading) {
    const chapter = chapters.get(location.hash);
    for (const child of main.children) child.hidden = Boolean(chapter && child !== chapter);
    footer.hidden = Boolean(chapter);
    if (chapter) document.body.dataset.chapter = chapter.id;
    else delete document.body.dataset.chapter;

    if (chapter || location.hash === '#top') {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (focusHeading) {
        const heading = (chapter || main).querySelector('h2, h1');
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
    // Re-measure sticky stages and the globe after their layout becomes visible.
    window.dispatchEvent(new Event('resize'));
  }

  window.addEventListener('hashchange', () => showLocation(true));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (link.matches('.scrollcue')) {
      event.preventDefault();
      chapters.get('#journey').scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    } else if (link.hash === location.hash && chapters.has(link.hash)) {
      event.preventDefault();
      showLocation(true);
    }
  });

  showLocation(false);
})();
