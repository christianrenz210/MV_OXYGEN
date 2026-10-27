/**
 * Scrollbars that show while scrolling and fade out once it stops.
 *
 * Inside the page (sidebar, modals, tables) an area is marked data-scrolling
 * while it scrolls and for a moment after; resources/css/app.css fades its
 * thumb from that.
 *
 * The page's own scrollbar cannot fade: Chrome and Edge do not repaint the
 * window scrollbar when its colour changes. So the native one is hidden
 * (app.css) and this draws a thumb of its own at the right edge, which fades
 * by opacity and can still be dragged.
 */
const IDLE_MS = 800;
const MIN_THUMB = 32;

export function fadeScrollbars(): void {
    const timers = new WeakMap<Element, number>();

    document.addEventListener(
        'scroll',
        (event) => {
            if (event.target === document) return; // the page: see pageScrollbar()
            const el = event.target;
            if (!(el instanceof Element)) return;

            el.setAttribute('data-scrolling', '');
            window.clearTimeout(timers.get(el));
            timers.set(el, window.setTimeout(() => el.removeAttribute('data-scrolling'), IDLE_MS));
        },
        { capture: true, passive: true },
    );

    pageScrollbar();
}

function pageScrollbar(): void {
    const root = document.documentElement;
    const thumb = document.createElement('div');
    thumb.className = 'page-scrollbar';
    thumb.setAttribute('aria-hidden', 'true');
    document.body.appendChild(thumb);

    let hideTimer = 0;
    let frame = 0;
    let drag: { startY: number; startScroll: number; ratio: number } | null = null;

    const scrollable = () => {
        const locked = getComputedStyle(document.body).overflowY === 'hidden' || getComputedStyle(root).overflowY === 'hidden';
        return !locked && root.scrollHeight > window.innerHeight + 1;
    };

    const place = () => {
        frame = 0;
        if (!scrollable()) {
            thumb.style.display = 'none';
            return;
        }
        const view = window.innerHeight;
        const total = root.scrollHeight;
        const height = Math.max(MIN_THUMB, (view / total) * view);
        const top = (window.scrollY / (total - view)) * (view - height);
        thumb.style.display = '';
        thumb.style.height = `${height}px`;
        thumb.style.transform = `translateY(${top}px)`;
    };
    const schedule = () => {
        if (!frame) frame = requestAnimationFrame(place);
    };

    const show = () => {
        thumb.classList.add('is-visible');
        window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => {
            if (!drag) thumb.classList.remove('is-visible');
        }, IDLE_MS);
    };

    window.addEventListener(
        'scroll',
        () => {
            schedule();
            show();
        },
        { passive: true },
    );
    window.addEventListener('resize', schedule, { passive: true });
    // Content that grows or shrinks (Inertia page changes, tables, accordions).
    new ResizeObserver(schedule).observe(document.body);
    // A modal locking the page (overflow: hidden on body) hides the thumb.
    new MutationObserver(schedule).observe(document.body, { attributes: true, attributeFilter: ['style', 'class'] });

    thumb.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        const view = window.innerHeight;
        const height = thumb.getBoundingClientRect().height;
        drag = { startY: event.clientY, startScroll: window.scrollY, ratio: (root.scrollHeight - view) / Math.max(view - height, 1) };
        thumb.setPointerCapture(event.pointerId);
        thumb.classList.add('is-dragging', 'is-visible');
    });
    thumb.addEventListener('pointermove', (event) => {
        if (drag) window.scrollTo(0, drag.startScroll + (event.clientY - drag.startY) * drag.ratio);
    });
    const endDrag = () => {
        if (!drag) return;
        drag = null;
        thumb.classList.remove('is-dragging');
        show();
    };
    thumb.addEventListener('pointerup', endDrag);
    thumb.addEventListener('pointercancel', endDrag);

    place();
}
