import {writeEmblemCollectionMigration} from './emblem-collection-writer.mjs';

const p=(d,fill)=>'<path d="'+d+'" fill="'+fill+'" fill-rule="evenodd"/>';
const circle=(x,y,r,fill)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
const type=(word,x,y,size,fill)=>'<text x="'+x+'" y="'+y+'" font-family="sans-serif" font-size="'+size+'" font-weight="700" fill="'+fill+'" text-anchor="middle">'+word+'</text>';
const svg=body=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="160" height="160">'+body+'</svg>';
const navy='#18324b', red='#a82f45', green='#286554', white='#fff3dc', plum='#513b67', sky='#5d9ab6', gold='#c8913e', charcoal='#243042', wine='#693449';

const football=[
  ['river-weir','水門のクラブ章',p('M12 15h76v70H12Zm7 7v56h62V22Z',navy)+
    p('M23 42h12V28h10v14h10V28h10v14h12v22H23Z',sky)+p('M23 64q13-8 26 0t28 0v9q-14 8-28 0t-26 0Z',navy)],
  ['iron-orbit','鉄輪のクラブ章',circle(50,50,42,red)+circle(50,50,33,white)+
    p('M21 55h58v8H21Zm12-14h34v7H33Zm12-20h10v58H45Z',red)],
  ['port-v','港町Vの切り文字',p('M9 23h16l25 47 25-47h16L50 90Z',navy)+
    p('M42 20h30L42 43V32H25Z',sky)],
  ['halfday','半日の縦割り盾',p('M16 9h68v61L50 93 16 70Z',green)+
    p('M23 16h27v68L23 66Z',white)+circle(50,46,14,gold)],
  ['narrow-fc','NFクラブモノグラム',p('M12 18h12l24 39V18h13v64H47L25 44v38H12Zm47 0h29v13H69v12h17v13H69v26H59Z',red)],
  ['pier-lights','桟橋の灯列',p('M8 69h84v12H8ZM19 40h8v23h-8Zm27-13h8v36h-8Zm27 13h8v23h-8Z',navy)+
    circle(23,31,5,gold)+circle(50,18,5,gold)+circle(77,31,5,gold)],
  ['ridge-athletic','峠のアスレティック章',p('M11 11h78v51L50 89 11 62Z',plum)+
    p('M19 60 39 31l11 11 12-21 19 39H65L61 47 49 65 40 53 32 60Z',white)],
  ['corner-ground','コーナーフラッグの円章',circle(50,50,42,green)+circle(50,50,36,white)+
    p('M32 27h7v40h32v7H32Zm9 0 27 10-27 10Z',green)+p('M42 55a13 13 0 0 1 13 12h-6a7 7 0 0 0-7-6Z',gold)],
];
const academy=[
  ['night-key','夜鍵の寮章',p('M39 13a15 15 0 1 1 0 30 15 15 0 0 1 0-30Zm0 7a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM36 40h7v31h16v7H43v9h-7Z',plum)+
    p('M64 20l4 9 9 4-9 3-4 9-3-9-9-3 9-4Z',gold)],
  ['quill','雨羽根の寮章',p('M14 77Q43 30 82 17L61 55 35 65l10-14-20 23Z',navy)+
    p('M13 84h64v6H13Z',sky)],
  ['briar','茨窓の寮章',p('M22 85V40Q22 17 50 9q28 8 28 31v45Zm7-7h42V40q0-16-21-23-21 7-21 23Z',wine)+
    p('M47 33h6v44h-6Zm0 21-13-8 2-5 14 8Zm3 5 14-11 3 5-14 11Z',green)],
  ['wax-hour','時の封蝋章',p('M50 7 63 14 78 13 84 29 92 42 87 57 87 72 72 80 61 91 45 88 30 91 19 79 6 70 8 53 4 39 15 26 20 12 36 14Z',red)+
    p('M29 27h42v7h-6Q64 44 55 50q10 6 10 16h6v7H29v-7h6q0-10 10-16-9-6-10-16h-6Zm14 8 7 9 7-9Zm0 30h14l-7-10Z',white)],
  ['eclipse-stag','月角の寮章',p('M26 16q-2 21 16 27l8-7 8 7q18-6 16-27l7 3q2 24-22 33l-3 17-6 13-6-13-3-17q-24-9-22-33Z',navy)+
    p('M49 13q-8 8 0 19-15-4-11-15 4-7 11-4Z',gold)],
  ['hushed-wing','静翼の寮章',p('M8 30q24-7 42 12 18-19 42-12L69 61 50 76 31 61Z',green)+
    p('M24 34q18 2 26 18 8-16 26-18L61 55l-11 8-11-8Z',white)],
  ['twin-tomes','二冊の魔導書',p('M13 28q21-6 37 6 16-12 37-6v40q-21-6-37 6-16-12-37-6Zm7 6v27q17-3 27 3V39q-11-8-27-5Zm33 5v25q10-6 27-3V34q-16-3-27 5Z',plum)+
    p('M48 15h4l1 6 6 2-6 2-1 6h-4l-1-6-6-2 6-2Z',gold)],
  ['glass-comet','硝子の彗星章',p('M59 13 86 41 58 67 32 41Zm0 12L43 41l15 15 16-15Z',sky)+
    p('M12 67 40 51l6 6-31 19Zm9 15 29-20 6 6-33 21Z',navy)],
];
const squads=[
  ['gate-three','三門先遣班',p('M15 21h18v40H15Zm26 0h18v50H41Zm26 0h18v40H67Z',navy)+p('M15 76h70v7H15Z',sky)],
  ['relay-r','軌道中継班',p('M14 15h49l21 21-21 21H43l33 27H55L32 64v20H14Zm18 14v14h25l7-7-7-7Z',green)],
  ['fourth-eye','第四観測班',p('M10 43 50 18l40 25v14L50 82 10 57Zm13 7 27 18 27-18-27-18Z',charcoal)+
    p('M50 37 63 50 50 63 37 50Z',sky)],
  ['two-steps','段差機動班',p('M13 26h30v22h24v22h20v12H55V60H31V38H13Z',navy)+
    p('M54 18h33v12H54Z',red)],
  ['twin-lines','双線偵察班',p('M11 22h20l38 56H49Zm20 0h20l38 56H69Z',navy)+
    p('M13 66h23v12H13Z',sky)],
  ['sentry','境界守備班',p('M18 15h64v70H18Zm11 11v48h42V26Z',charcoal)+
    p('M34 54 50 33l16 21H54v14h-8V54Z',red)],
  ['vector-dash','折線追跡班',p('M8 31h31l17 15 21-24 11 8-31 35-23-21H8Z',green)+
    p('M8 73h25v6H8Zm33 0h12v6H41Z',charcoal)],
  ['signal-eight','八号信号班',p('M25 11h50l14 14v50L75 89H25L11 75V25Z',navy)+
    p('M36 24h28l8 8v12l-7 6 7 6v12l-8 8H36l-8-8V56l7-6-7-6V32Zm2 10v10h24V34Zm0 22v10h24V56Z',white)],
];
await writeEmblemCollectionMigration({
  collections:[
    [football,'pitch','サッカー・クラブ章',design=>svg(design[2])],
    [academy,'guild','魔法学院・寮章',design=>svg(design[2])],
    [squads,'unit','近未来・部隊章',design=>svg(design[2])],
  ],
  startOrder:500,migration:'0067_distinct_club_academy_unit_marks.sql',
  description:'Add individually drawn football, academy and unit marks.',
});
