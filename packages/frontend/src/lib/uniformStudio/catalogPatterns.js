const patterns = {
  'apex': (accent, id) => `<g data-studio-pattern="apex" fill="${accent}">
    <path d="M60 188 300 320 540 188V240L300 377 60 240Z"/><path d="M60 260 300 396 540 260v10L300 407 60 270Z" opacity=".55"/>
  </g>`,
  'canal': (accent, id) => `<g data-studio-pattern="canal" fill="${accent}">
    <path d="M182 70h24v510h-24zM214 70h5v510h-5zM390 70h18v510h-18zM416 70h4v510h-4z"/><path d="M225 70h3v510h-3zM381 70h3v510h-3z" opacity=".5"/>
  </g>`,
  'rain': (accent, id) => `<g data-studio-pattern="rain" fill="${accent}">
    <defs><pattern id="${id}-rain" width="42" height="60" patternUnits="userSpaceOnUse"><path d="m1 30 12-20m5 45 18-30m-2 31 5-8" fill="none" stroke="${accent}" stroke-width="3" opacity=".65"/></pattern></defs><rect x="60" y="88" width="480" height="490" fill="url(#${id}-rain)"/>
  </g>`,
  'split-court': (accent, id) => `<g data-studio-pattern="split-court" fill="${accent}">
    <path d="M60 65H257V241H335V399H279V580H60Z" opacity=".93"/><path d="M257 65h10v166h78v178h-56v171h-10V399h56V241h-78Z" opacity=".42"/>
  </g>`,
  'dune': (accent, id) => `<g data-studio-pattern="dune" fill="${accent}">
    <path d="M55 470Q179 334 300 438T545 458v122H55Z" opacity=".33"/><path d="M55 522Q205 468 326 480T545 415v165H55Z" opacity=".7"/><path d="M55 555Q210 515 332 534T545 477v103H55Z"/>
  </g>`,
  'rally': (accent, id) => `<g data-studio-pattern="rally" fill="${accent}">
    <defs><pattern id="${id}-rally" width="80" height="80" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)"><path d="M0 0h40v40H0zM40 40h40v40H40z" fill="${accent}" opacity=".83"/></pattern></defs><path d="M65 360 535 190v141L65 500Z" fill="url(#${id}-rally)"/>
  </g>`,
  'arch': (accent, id) => `<g data-studio-pattern="arch" fill="${accent}">
    <path d="M66 233Q180 158 224 285T275 580h-19Q239 386 203 287T66 256ZM534 233Q420 158 376 285T325 580h19Q361 386 397 287T534 256Z"/><path d="M68 206Q181 129 234 250M532 206Q419 129 366 250" fill="none" stroke="${accent}" stroke-width="5" opacity=".65"/>
  </g>`,
  'relay': (accent, id) => `<g data-studio-pattern="relay" fill="${accent}">
    <path d="M60 234h222l30 37h228v25H299l-31-37H60Z"/><path d="M60 283h180l42 48h258v9H277l-42-48H60Z" opacity=".54"/>
  </g>`,
  'track-loops': (accent, id) => `<g data-studio-pattern="track-loops" fill="${accent}">
    <g fill="none" stroke="${accent}" stroke-width="4"><rect x="175" y="299" width="425" height="190" rx="95"/><rect x="162" y="286" width="451" height="216" rx="108"/><rect x="149" y="273" width="477" height="242" rx="121"/><rect x="136" y="260" width="503" height="268" rx="134"/><rect x="123" y="247" width="529" height="294" rx="147"/></g>
  </g>`,
  'mosaic': (accent, id) => `<g data-studio-pattern="mosaic" fill="${accent}">
    <path d="M70 130 243 211 160 321 254 400 60 575Z" opacity=".27"/><path d="m70 130 173 81-113 22Zm90 191 94 79-110 25ZM60 575l84-150 36 150Z" opacity=".85"/><path d="m130 233 30 88 83-110Zm14 192 110-25-74 175Z" opacity=".54"/>
  </g>`,
  'foam': (accent, id) => `<g data-studio-pattern="foam" fill="${accent}">
    <defs><pattern id="${id}-foam" width="46" height="48" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="4" fill="${accent}"/><circle cx="33" cy="34" r="7" fill="${accent}" opacity=".7"/></pattern></defs><path d="M60 415Q300 483 540 360v220H60Z" fill="url(#${id}-foam)"/><path d="M60 521Q300 553 540 452v128H60Z" opacity=".24"/>
  </g>`,
  'weave': (accent, id) => `<g data-studio-pattern="weave" fill="${accent}">
    <defs><pattern id="${id}-weave" width="98" height="112" patternUnits="userSpaceOnUse"><path d="M11 0h18v112H11zM38 0h4v112h-4z" fill="${accent}" opacity=".38"/><path d="M0 23h98v16H0zM0 48h98v4H0z" fill="${accent}" opacity=".46"/></pattern></defs><rect x="60" y="65" width="480" height="515" fill="url(#${id}-weave)"/>
  </g>`,
  'glacier': (accent, id) => `<g data-studio-pattern="glacier" fill="${accent}">
    <path d="M60 356 540 138v58L60 414Z"/><path d="M60 432 540 212v12L60 444Zm0 30 480-220v6L60 468Z" opacity=".64"/>
  </g>`,
  'grove': (accent, id) => `<g data-studio-pattern="grove" fill="${accent}">
    <g fill="none" stroke="${accent}" stroke-linecap="round"><path d="M160 100C238 220 131 351 218 521M225 100C313 246 198 352 272 572M346 90C267 220 416 380 362 562M416 90C345 240 480 334 432 518" stroke-width="7" opacity=".64"/><path d="M189 112C263 233 159 367 247 561M386 112C320 247 455 350 402 552" stroke-width="2.5"/></g>
  </g>`,
  'gate': (accent, id) => `<g data-studio-pattern="gate" fill="${accent}">
    <path d="M70 100h85l57 98v121l-32 60v191H70Zm460 0h-85l-57 98v121l32 60v191h110Z" opacity=".82"/><path d="m217 188 11 20v105l-11 22Zm166 0-11 20v105l11 22Z" opacity=".58"/>
  </g>`,
  'sunbeam': (accent, id) => `<g data-studio-pattern="sunbeam" fill="${accent}">
    <path d="M183 577 58 370l18-29Zm11 0L80 222l28-42Zm8 0 49-467 38 7Zm6 0 201-386 34 32Zm7 0 329-233v55Zm12 0 317-101v42Z" opacity=".87"/>
  </g>`,
};

export function renderCatalogPattern(kind, accent, id) {
  return Object.hasOwn(patterns, kind) ? patterns[kind](accent, id) : '';
}
