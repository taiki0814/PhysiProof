// Original, single-ink artwork in the Studio garment coordinate space.
// Each silhouette leaves the name and number independently editable.
const bands = (positions, width, height = 520) =>
  positions.map(x => `<rect x="${x}" y="60" width="${width}" height="${height}"/>`).join('');
const hoops = (positions, height) =>
  positions.map(y => `<rect x="60" y="${y}" width="480" height="${height}"/>`).join('');

export const footballPatterns = [
  ['vertical-wide', '太幅縦縞', '幅の広い縦帯が身頃を通る定番の縦縞。', bands([125, 261, 397], 78)],
  ['vertical-narrow', '細幅縦縞', '細い縦帯を等間隔に並べた縦縞。', bands([94, 147, 200, 253, 306, 359, 412, 465], 22)],
  ['vertical-alternating', '太細の縦縞', '太い帯の脇に細い線を添えた縦縞。', bands([124, 268, 412], 52) + bands([188, 332, 476], 8)],
  ['vertical-fade', '裾に広がる縦縞', '腰から裾へ向けて太くなる縦縞。', '<path d="M168 214 135 580h54Zm65 60-19 306h42Zm67 24-19 282h38Zm67-24-23 306h42Zm65-60-21 366h54Z"/>'],
  ['center-panel', '中央の太ライン', '身頃の中央に一本の幅広いライン。', bands([247], 106)],
  ['center-rail', '中央の縁取りライン', '中央の帯を細身の平行線で挟む縦柄。', bands([272], 56) + bands([252, 342], 5)],
  ['offset-rail', '片寄せ縦ライン', '身頃の片側に太い帯と細い縁を寄せた縦柄。', bands([183], 47) + bands([241, 252], 4)],
  ['pin-dash', '点線ピンストライプ', '短い縦線の列をずらして配置した軽い縦柄。', '<path d="M125 60v520m58-520v520m58-520v520m58-520v520m58-520v520m58-520v520m58-520v520" fill="none" stroke="#161e2b" stroke-width="4" stroke-dasharray="19 13"/>'],
  ['hoops-wide', '太幅ボーダー', '太い横帯が等間隔に並ぶボーダー。', hoops([143, 267, 391, 515], 59)],
  ['hoops-thin', '細幅ボーダー', '細い横帯と広い無地を交互に重ねたボーダー。', hoops([108, 158, 208, 258, 308, 358, 408, 458, 508], 12)],
  ['chest-band', '胸の太帯', '胸元に一本の太い水平帯。', hoops([224], 92)],
  ['chest-trim', '胸の二重縁取り', '胸帯の上下に細いラインを並べた柄。', hoops([247], 51) + hoops([232, 308], 5)],
  ['low-double', '腰のダブルライン', '腰まわりに太さの違う横帯を二本。', hoops([415], 22) + hoops([447], 52)],
  ['rising-bands', '段差ボーダー', '中央で高さが切り替わる横帯。', '<path d="M60 213h240v-55h240v40H331v55H60Zm0 125h240v-55h240v26H319v55H60Zm0 114h240v-55h240v16H312v55H60Z"/>'],
  ['diagonal-sash', '斜めのたすき帯', '片肩から反対側の裾へ伸びる太い斜め帯。', '<path d="m98 79 459 388v81L65 131Z"/>'],
  ['diagonal-reverse', '逆向きたすき帯', '反対の肩から落ちる斜め帯と細い縁取り。', '<path d="M509 90 60 461v84l480-404Z"/><path d="M540 169 60 573v-8l480-405Z" opacity=".62"/>'],
  ['diagonal-double', '二連スラッシュ', '二本の斜め線で身頃を切り替える柄。', '<path d="M60 434 540 169v28L60 462Zm0 65 480-265v15L60 514Z"/>'],
  ['chest-chevron', '胸のV字ライン', '胸の中央へ落ち込む一段のV字。', '<path d="M60 173 300 273 540 173v36L300 314 60 209Z"/>'],
  ['nested-chevron', '二段V字ライン', '襟の下に太いVと細いVを重ねた柄。', '<path d="M60 110 300 235 540 110v26L300 264 60 136Zm0 52 240 130 240-130v8L300 301 60 170Z"/>'],
  ['shoulder-square', '角形の肩切替', '肩から胸の上部を角形に切り替える柄。', '<path d="M60 60h480v149H399l-49-40H250l-49 40H60Z"/>'],
  ['sleeve-caps', '袖の切替パネル', '左右の袖を塗り分け、身頃を広く空けた柄。', '<path d="M60 65h147l-15 109-39 124H60Zm480 0H393l15 109 39 124h93Z"/>'],
  ['side-panels', '脇の切替パネル', '脇から裾へ広がる左右のパネル。', '<path d="M60 243h143l35 337H60Zm480 0H397l-35 337h178Z"/>'],
  ['side-piping', 'サイドの曲線パイピング', '前後に流れる脇の細いカーブ。', '<path d="M167 225q37 98 40 173t34 182m192-355q-37 98-40 173t-34 182" fill="none" stroke="#161e2b" stroke-width="7"/>'],
  ['half-split', '左右ツートーン', '身頃の色を中心で分ける左右切替。', '<path d="M60 60h240v520H60Z"/>'],
  ['quarters', '4分割パネル', '身頃を上下左右に分けた大きな市松。', '<path d="M60 60h240v263H60Zm240 263h240v257H300Z"/>'],
  ['chest-checker', '胸の市松帯', '胸に小さなチェックを二段並べた帯。', '<defs><pattern id="tile" width="72" height="72" patternUnits="userSpaceOnUse"><path d="M0 0h36v36H0Zm36 36h36v36H36Z"/></pattern></defs><path d="M60 217h480v90H60Z" fill="url(#tile)"/>'],
  ['diamond-field', 'ひし形ジャカード', '細線のひし形を身頃全体に敷いた幾何学柄。', '<defs><pattern id="tile" width="64" height="80" patternUnits="userSpaceOnUse"><path d="M32 2 62 40 32 78 2 40Z" fill="none" stroke="#161e2b" stroke-width="3"/></pattern></defs><path d="M60 60h480v520H60Z" fill="url(#tile)" opacity=".68"/>'],
  ['terrace', 'テラスの段々模様', '裾から段々にせり上がる直線のパネル。', '<path d="M60 483h64v-29h65v-27h65v-26h92v26h65v27h65v29h64v97H60Z"/><path d="M60 461h56v-30h65v-26h65v-25h108v25h65v26h65v30h56v5h-61v-30h-65v-26h-65v-25h-98v25h-65v26h-65v30H60Z" opacity=".54"/>'],
  ['touchline', 'タッチライン曲線', 'ピッチの線を思わせる円弧と細い平行線。', '<path d="M60 374h480m-480 110h480M152 484a148 148 0 0 1 296 0" fill="none" stroke="#161e2b" stroke-width="5"/><path d="M60 496h480v4H60Z" opacity=".54"/>'],
  ['dot-rise', '裾のドットグラデーション', '裾から上へ、小さくほどけるドット。', '<defs><pattern id="tile" width="48" height="45" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="5"/><circle cx="36" cy="35" r="5"/></pattern></defs><path d="M60 392h480v188H60Z" fill="url(#tile)" opacity=".35"/><path d="M60 454h480v126H60Z" fill="url(#tile)" opacity=".62"/>'],
  ['mesh-angle', 'アングルメッシュ', '斜行する細かな線を脇側に重ねた柄。', '<defs><pattern id="tile" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M-14 14 14-14M0 28 28 0m-14 42 28-28" fill="none" stroke="#161e2b" stroke-width="4"/></pattern></defs><path d="M60 64h238L178 580H60Zm480 210-143 306h143Z" fill="url(#tile)" opacity=".84"/>'],
  ['split-wave', '弧を描く身頃切替', '身頃の下部を左右非対称の曲線で切り替える柄。', '<path d="M60 375q145-45 234 37t246-25v193H60Z"/><path d="M60 351q145-45 234 37t246-25v9q-157 106-246 25T60 360Z" opacity=".52"/>'],
];
