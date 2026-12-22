// Original, layered vector masters. Every paint belongs to an authored semantic
// part; the same geometry renders both the artwork and its recoloring mask.
export const rewardArt=[
  ['corner-swallow','街角のツバメ','small'],['moon-lantern','月夜のランタン','small'],
  ['wayfinder-owl','道標のフクロウ','medium'],['alley-cat','秘密の路地猫','medium'],
  ['sky-griffin','天空のグリフォン','large'],['lost-city-key','幻都の鍵','large'],
  ['first-step','はじまりの一歩',1000],['city-strider','街を駆ける者',10000],
  ['wind-chaser','風を追う者',100000],['horizon-traveler','地平線の旅人',500000],
  ['world-wings','世界を巡る翼',2000000],['endless-footprints','果てなき足跡',10000000],
];
const palettes=[
  ['#38C6C0','#E8FAE9','#F5BB66','#E06B66','#142C44','#FFFFFF'],
  ['#E7B958','#FFF1C1','#344F79','#B79CE0','#20273F','#FFFFFF'],
  ['#EAB969','#FFF0C9','#2E727C','#CE684F','#1C3348','#FFFFFF'],
  ['#8BA7DD','#DBE8FF','#F3C56C','#DA8CAC','#222D47','#FFFFFF'],
  ['#F2C96B','#FFF0BD','#427B99','#DF8366','#182B43','#FFFFFF'],
  ['#EBC276','#FFF0B8','#7872B6','#54B9B3','#252B48','#FFFFFF'],
  ['#60BE91','#D6F3BD','#6FA8B5','#E7B774','#1D3B3C','#FFFFFF'],
  ['#F08362','#FFF1D2','#599CAD','#E9BD6F','#22394B','#FFFFFF'],
  ['#54BCD0','#E0F8FF','#6C8CC7','#E8BF6A','#1E3451','#FFFFFF'],
  ['#ECA86A','#FFEAC0','#69AAA2','#6481B3','#25364D','#FFFFFF'],
  ['#7EBCCA','#E1F7ED','#8C88C4','#E5BE69','#23324D','#FFFFFF'],
  ['#BE9AE0','#EEE3FF','#5689B9','#E8BF6B','#242E50','#FFFFFF'],
];
export function renderRewardEmblem(index,mask=false){
  const colors=mask?['#E02020','#20E020','#2020E0','#E0E020','#E020E0','#20E0E0']:palettes[index];
  const c=n=>colors[n-1];
  const path=(d,p=1,w=1.8)=>`<path d="${d}" fill="${c(p)}" stroke="${c(5)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const line=(d,p=5,w=1.5)=>`<path d="${d}" fill="none" stroke="${c(p)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const circle=(x,y,r,p=1,w=1.5)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c(p)}" stroke="${c(5)}" stroke-width="${w}"/>`;
  const star=(x,y,r=4,p=4)=>path(`M${x} ${y-r}l${r*.3} ${r*.68} ${r*.7} ${r*.32}-${r*.7} ${r*.32}-${r*.3} ${r*.68}-${r*.3}-${r*.68}-${r*.7}-${r*.32} ${r*.7}-${r*.32}Z`,p,.8);
  const mirror=s=>s+`<g transform="translate(128 0) scale(-1 1)">${s}</g>`;
  const feather=(x,y,a=0)=>`<g transform="translate(${x} ${y}) rotate(${a})">${path('M0 0C-8-9-9-21-2-31C6-21 8-10 0 0Z',1,1.1)}${line('M0-3L-2-24',2,1.2)}</g>`;
  const laurel=mirror(Array.from({length:5},(_,i)=>feather(27-i*3,100-i*9,-30-i*8)).join(''));
  let art='';
  switch(index){
    case 0: // A soaring swallow, open silhouette and long forked tail.
      art=circle(67,60,38,3,2)+line('M12 64C23 64 28 62 36 57M12 74L30 71M20 86L38 79',3,3)
        +path('M21 93L49 72C36 59 29 44 30 20C44 26 56 42 64 54L77 47L87 33L92 45L108 46L98 55L85 57C78 68 66 76 59 79L43 108L45 86Z',1,2.6)
        +path('M38 35C45 49 50 57 60 64L49 69C40 60 35 47 38 35Z',2,1.2)
        +path('M65 60L80 51L91 51L80 62L66 68Z',2,1.1)
        +line('M46 44L54 60M40 50L49 64M55 76L39 97',5,1.3)
        +circle(86,47,1.7,5,.2)+star(103,77,5)+star(18,41,3)+line('M62 105L91 90',3,2);
      break;
    case 1:
      art=path('M91 14C47 1 14 39 24 77C32 106 63 117 89 102C61 105 39 86 39 61C39 37 61 18 91 14Z',4,2.4)
        +line('M69 13V31',3,3)+circle(69,29,6,3)
        +path('M47 46L53 36H85L92 46L86 52H53Z',1,2)
        +path('M49 52H89L86 91L76 102H61L52 91Z',1,2.3)
        +path('M57 56H81L79 87L72 94H65L59 87Z',2,1.5)
        +path('M68 88C53 76 69 64 68 60C83 72 79 84 68 88Z',4,1)
        +line('M68 56V94M55 66H84M54 86H83',3,2)+path('M57 100H81L86 106H52Z',3,1.5)
        +line('M56 41H82M59 104H79',2,1.2)+star(104,31,5)+star(16,44,3)+star(101,91,3);
      break;
    case 2:
      art=circle(64,66,45,3,2.2)+mirror(path('M64 15L69 31L64 26L59 31Z',4,1.2))
        +path('M64 111L57 96H71Z',4,1.2)+line('M18 66H27M101 66H110M64 102V108',2,1.5)
        +path('M31 34L50 43L64 39L79 43L98 34L93 61C104 85 83 99 64 101C45 99 24 85 35 61Z',1,2.4)
        +mirror(path('M36 49C41 44 51 46 61 55L58 78C43 85 28 68 36 49Z',2,1.5))
        +mirror(circle(47,61,8,3,1.3)+circle(48,62,3,5,.4)+circle(50,59,1.6,6,0))
        +path('M58 72L64 64L70 72L64 82Z',4,1.4)
        +mirror(line('M36 42L47 49M35 78L45 85M44 83L48 91M53 86L55 95',5,1.5))
        +line('M60 86L64 89L68 86M61 94L64 96L67 94',2,1.5)+star(15,27,3);
      break;
    case 3:
      art=path('M93 61C122 48 121 98 92 109C65 120 35 111 33 89C31 72 47 67 51 77C36 72 33 90 46 98C66 112 101 100 103 81C105 73 100 69 94 75Z',3,2.3)
        +path('M34 51L31 18L52 35L72 34L94 18L90 55C100 74 86 88 64 89C42 90 25 75 34 51Z',1,2.4)
        +mirror(path('M37 30L48 39L39 45Z',4,1.2))
        +mirror(path('M39 56Q49 50 58 59Q48 67 39 56Z',2,1.2)+line('M49 55V62',5,2))
        +path('M59 69H69L64 74Z',4,1)+line('M64 75Q57 81 53 74M64 75Q70 81 75 74M37 69L22 66M37 75L22 78M90 69L104 66',5,1.3)
        +path('M46 90L68 84L76 91L65 99L48 101Z',2,1.7)
        +circle(78,91,8,3,1.8)+circle(78,91,3,5,0)+path('M73 97L59 111L54 107L58 103L55 100L59 96L62 100L69 93Z',3,1.3)
        +star(108,32,4)+star(18,48,3);
      break;
    case 4:
      art=circle(64,58,32,3,2)+mirror(path('M57 65C40 55 40 31 11 14C13 32 23 48 34 56L13 45C18 63 29 72 43 76L20 70C27 84 45 88 57 81Z',1,2.3))
        +mirror(line('M18 26L45 61M20 39L44 66M22 55L47 72M31 76L49 77',2,1.6))
        +path('M49 63L52 42L61 31L78 35L87 44L74 49L69 58L80 73L77 94L85 106L72 109L62 92L55 100L42 104L40 98L49 86L44 74Z',2,2.3)
        +path('M57 34L56 19L68 29L77 28L80 39Z',1,1.6)+path('M76 38L89 43L78 48L73 45Z',4,1.3)
        +circle(70,37,2.2,5,0)+path('M53 51L61 52L54 64L63 62L58 76L49 73Z',1,1.2)
        +line('M50 92L58 96M72 99L80 103M45 102L53 100M74 108L82 106',5,1.2)
        +path('M77 80C104 69 115 83 99 95L92 89L97 84L82 88Z',1,1.5)
        +star(64,12,4)+star(14,96,3)+star(111,96,3);
      break;
    case 5:
      art=path('M64 10L102 31V76L64 116L26 76V31Z',3,2.4)+path('M64 17L95 35V73L64 106L33 73V35Z',5,1)
        +path('M38 67V39H47V30H54V49H61V24L66 16L71 24V48H77V35H85V67Z',1,1.8)
        +line('M42 44V50M50 38V46M65 29V35M67 42V50M81 42V48',2,2)
        +mirror(path('M39 68L47 62L84 96L79 103L72 97L76 93L68 87L64 91L59 86L63 82Z',1,1.3)
          +circle(39,64,11,1,1.8)+circle(39,64,5,5,1))
        +path('M56 64L64 58L72 64L64 72Z',4,1.3)+star(17,34,4)+star(110,54,4)+star(64,91,3,2);
      break;
    case 6:
      art=circle(64,65,43,3,2.2)+laurel
        +path('M49 91C36 85 40 72 46 62L60 40C66 30 81 34 86 43C94 59 77 73 74 83C70 97 60 100 49 91Z',1,2.4)
        +path('M49 86C44 82 49 74 52 70L63 49C69 39 79 40 81 48C84 57 72 69 69 78C66 87 60 93 49 86Z',2,1.4)
        +line('M55 63L69 70M60 55L74 62M64 48L79 54M49 76L65 83',1,3)
        +path('M60 38C45 32 38 20 43 11C59 13 66 24 60 38Z',1,1.7)+path('M61 38C61 22 72 13 84 16C84 30 73 38 61 38Z',2,1.7)
        +line('M60 45V32M59 32L48 19M62 32L77 22',5,1.3)+star(100,34,4)+star(27,55,3);
      break;
    case 7:
      art=path('M18 83V50H30V33H43V48H52V24H64V45H75V35H86V55H99V44H110V83Z',3,2.2)
        +[24,36,56,68,80,104].map((x,i)=>line(`M${x} ${i%2?58:64}V72`,2,2)).join('')
        +path('M25 80L41 72L47 56L58 62L64 74L84 82L100 83C111 84 113 97 104 101H29C18 99 17 88 25 80Z',1,2.4)
        +path('M23 91C45 97 81 92 109 92L108 100H25Z',2,1.6)
        +path('M46 73L58 71L70 83L53 86L38 83Z',2,1.2)
        +line('M49 66L60 69M47 71L63 75M43 76L62 81M31 98V102M40 97V102M51 98V102M65 98V102M81 98V102M97 98V102',5,1.2)
        +line('M11 108H100M15 114H59',4,2.2)+star(101,24,4)+star(29,21,3);
      break;
    case 8:
      art=path('M15 64C36 28 76 17 110 27C90 30 82 37 74 44L109 41L88 54L113 53L88 66L66 69L47 87L26 91L44 72Z',1,2.5)
        +path('M30 64C49 42 70 31 92 30L63 54L49 68Z',2,1.4)
        +path('M56 60L68 52L81 48L93 52L86 59L76 60L69 67Z',4,1.4)
        +circle(80,52,1.6,5,0)+line('M55 47L47 62M68 39L59 54M77 36L68 48M67 60L58 69',5,1.3)
        +line('M16 101C39 107 73 101 93 83M24 111C58 113 92 98 110 76M12 88L27 79',3,3)
        +star(25,36,4)+star(103,103,3);
      break;
    case 9:
      art=circle(64,61,46,4,2.2)+circle(70,43,18,1,1.6)
        +path('M19 68L45 33L64 64L84 44L109 72V86H19Z',3,2)
        +path('M34 48L45 33L55 50L47 46L43 51L39 46Z',2,1.2)
        +path('M74 57L84 44L94 58L87 55L83 60L79 54Z',2,1.1)
        +path('M18 80Q44 65 65 77Q91 66 110 79L103 96L64 114L25 96Z',1,2)
        +path('M59 75C97 84 33 88 47 106L64 114L80 106C56 94 110 84 68 75Z',2,1.7)
        +line('M65 80L69 82M63 88L58 91M58 100L63 103M31 87L40 84M86 91L99 85',5,1.3)
        +star(21,25,3)+star(103,30,4)+line('M46 13L48 19M85 14L83 20',2,1.8);
      break;
    case 10:
      art=mirror(path('M47 61C32 46 23 30 9 22L13 42L27 55L11 48C14 64 25 74 42 79L20 73C27 89 45 94 55 88Z',2,2.2))
        +mirror(line('M15 32L39 62M18 53L40 69M26 79L45 82',1,1.5))
        +circle(64,63,32,1,2.3)+path('M46 37L51 47L44 55L52 62L50 70L61 79L63 94C43 94 29 75 33 58Z',3,1.2)
        +path('M71 33L69 47L80 52L84 63L92 66L95 57L86 41Z',3,1.3)
        +path('M72 68L83 66L89 76L81 88L73 82Z',3,1.1)
        +line('M35 63H94M64 31C48 48 48 79 64 95M64 31C81 49 81 80 64 95M40 44Q64 57 87 44M38 82Q64 68 91 82',5,.9)
        +`<ellipse cx="64" cy="64" rx="53" ry="16" transform="rotate(-26 64 64)" fill="none" stroke="${c(4)}" stroke-width="3"/>`
        +star(110,40,5)+star(64,110,4);
      break;
    case 11:
      art=circle(64,62,45,3,2.2)+path('M64 17C46 39 89 43 65 62C32 84 79 88 64 108H84C111 81 53 80 80 61C107 41 65 36 77 19Z',1,1.5)
        +line('M71 25L68 33M72 43L79 49M74 63L67 69M68 82L79 87M77 98L74 105',2,2)
        +path('M26 40C21 34 28 25 34 29C39 33 33 39 31 43Z',2,1.3)+circle(35,23,3,2,.7)+circle(30,21,2,2,.6)
        +path('M41 66C33 63 36 53 42 52C49 53 47 62 46 66Z',4,1.3)+circle(41,47,3,4,.7)+circle(36,49,2,4,.6)
        +path('M29 91C22 86 28 77 34 79C40 83 35 90 34 94Z',2,1.3)+circle(35,73,3,2,.7)
        +line('M31 43L41 47M41 66L35 73',4,1)+star(96,31,5)+star(105,76,4)+star(18,65,3)+star(51,12,3)
        +line('M97 37L104 69M104 81L91 102M22 68L25 79',4,1);
      break;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 128 128"><title>${rewardArt[index][1]}</title>${art}</svg>`;
}
export const rewardPartNames=['主役','ハイライト','背景・翼','装飾','輪郭','光'];
export const rewardPartColors=index=>palettes[index];
