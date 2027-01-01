import './example-info.mjs'

function run () {
    if (document.body.classList.contains('_testStarted')) return
    // the page is white before the viewer draws, also with a dark system theme, or as the example's style says (its
    // loading screen starts on the same color)
    const rgb = getComputedStyle(document.documentElement).backgroundColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
    const dark = rgb && rgb[1] * 0.3 + rgb[2] * 0.6 + rgb[3] * 0.1 < 128;
    const div = document.createElement('div');
    Object.assign(div.style, {
        position: 'fixed', top: 0, left: 0, bottom: 0, right: 0, width: 'auto', height: 'max-content',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column',
        background: 'transparent', pointerEvents: 'none',
        zIndex: '49', // loading screen is 50
        transition: 'opacity 0.5s ease',
        color: dark ? '#fff' : '#222',
        fontSize: '1.25rem',
        margin: 'auto',
    });
    // the outline of the logo, in the place where LoadingScreenPlugin shows it when the script has loaded (see its logo.css)
    div.innerHTML = '<style>@keyframes tpLogoWait{50%{opacity:.08}}</style>' +
        '<div style="position:relative;width:min(13rem,34vh);aspect-ratio:1"><svg viewBox="605 -20 672 672" style="position:absolute;width:92.7%;left:4.5%;top:-5.6%;opacity:.18;animation:tpLogoWait 2s infinite ease-in-out"><path d="M782 193C818 127 830 70 909 70C989 70 1021 137 1080 218C1136 294 1205 378 1205 451C1205 508 1153 551 1084 551L780 546C688 544 649 470 699 371ZM860 391Q854 407 872 408C892 410 963 411 1001 402Q1016 399 1016 388C1016 370 973 306 949 284C936 273 927 272 919 282C900 303 869 362 860 391Z"></path></svg></div>' +
        '<div style="font:1rem -apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif;padding-top:.5rem;margin:1rem 0 3.5rem">Loading Files</div>';
    document.body.appendChild(div);
    let removed = false

    function remove () {
        if (removed) return
        removed = true
        div.style.opacity = '0';
        setTimeout(() => div.remove(), 600);
    }

    window.addEventListener('threepipe-test-started', remove)
    setTimeout(remove, 8000); // remove after 5 seconds if not removed
}
run()
