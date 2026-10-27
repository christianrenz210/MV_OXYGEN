/**
 * Marks an area as scrolling (data-scrolling) while it scrolls and for a
 * moment after, so its scrollbar shows and then fades out (resources/css/app.css).
 * One listener on the document catches the page and every scrolling area in it.
 */
export function fadeScrollbars(): void {
    const timers = new WeakMap<Element, number>();

    document.addEventListener(
        'scroll',
        (event) => {
            const el = event.target === document ? document.documentElement : event.target;
            if (!(el instanceof Element)) return;

            el.setAttribute('data-scrolling', '');
            window.clearTimeout(timers.get(el));
            timers.set(el, window.setTimeout(() => el.removeAttribute('data-scrolling'), 800));
        },
        { capture: true, passive: true },
    );
}
