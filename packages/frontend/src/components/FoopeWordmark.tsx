import './FoopeWordmark.css';

/** Original outlined lettering: portable on WebView, without a downloaded font. */
export default function FoopeWordmark() {
  return <svg className="pp-wordmark" viewBox="0 0 204 76" role="img" aria-label="foope" focusable="false">
    <g className="pp-wordmark-letters" fillRule="evenodd" strokeLinejoin="round" paintOrder="stroke fill">
      <path transform="rotate(-7 24 38)" d="M13 61V36H6V25h7v-5C13 6 24 2 39 6l-2 11c-8-2-11 0-11 6v2h12v11H26v25Z"/>
      <path transform="rotate(5 59 42)" d="M39 42c0-15 7-23 21-23 14 0 21 8 21 23 0 14-8 22-21 22-14 0-21-8-21-22Zm14 0c0 8 2 11 7 11 5 0 7-4 7-11s-2-12-7-12-7 5-7 12Z"/>
      <path transform="rotate(-5 101 43)" d="M81 43c0-15 7-23 21-23 14 0 21 8 21 23 0 14-8 22-21 22-14 0-21-8-21-22Zm14 0c0 8 2 11 7 11 5 0 7-4 7-11s-2-12-7-12-7 5-7 12Z"/>
      <path transform="rotate(5 141 44)" d="M126 23h12v4c3-4 7-6 12-6 12 0 18 8 18 22s-7 22-18 22c-5 0-8-2-11-4v11h-13Zm13 20c0 7 2 11 7 11s8-4 8-11-3-11-8-11-7 4-7 11Z"/>
      <path transform="rotate(-7 181 42)" d="M167 43c0-15 7-23 19-23 13 0 19 9 18 26h-24c1 6 6 9 19 4l4 10c-22 9-36 0-36-17Zm13-6h12c-1-6-10-7-12 0Z"/>
    </g>
  </svg>;
}
