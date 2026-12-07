/**
 * 西子灣建物的樓層與立面。有出處的樓層才寫死。
 * 樓層來源：校安組樓層平面圖、OpenStreetMap building:levels、
 * 校方新聞與校區圖。沒有出處的未命名輪廓才用輪廓大小估計。
 * 1 層高預設 0.36（3.6 公尺）。
 * 立面顏色對照校園照片：多數校舍是紅磚，蔣公行館是綠牆。
 * 有名字的地標再用柱列、水平腰線、坡頂或底層柱廊分成不同形體。
 */

const FLOOR = 0.36;

export const BUILDING_STYLES = {
  academic: {
    wall: '#b15a45',
    band: '#d4cfc4',
    frame: '#cfc8bc',
    glass: '#2c3942',
    roof: '#8d4638',
    bay: 0.84,
    layout: 'punched',
  },
  ribbon: {
    wall: '#c06850',
    band: '#d8d2c6',
    frame: '#c8c2b6',
    glass: '#314048',
    roof: '#944c3c',
    bay: 1.6,
    layout: 'ribbon',
  },
  glass: {
    wall: '#c16b52',
    band: '#d2ccc0',
    frame: '#c4beb2',
    glass: '#2a3840',
    roof: '#8f4a3c',
    bay: 0.55,
    layout: 'punched',
  },
  lab: {
    wall: '#a45448',
    band: '#cfc8bb',
    frame: '#c2bbb0',
    glass: '#2e3c44',
    roof: '#864438',
    bay: 0.62,
    layout: 'narrow',
  },
  dorm: {
    wall: '#c4896a',
    band: '#b58368',
    frame: '#a87862',
    glass: '#3a403e',
    roof: '#9a5342',
    bay: 0.4,
    layout: 'dorm',
  },
  staff: {
    wall: '#b97862',
    band: '#c4a08c',
    frame: '#b08c78',
    glass: '#3a4448',
    roof: '#8d5344',
    bay: 0.55,
    layout: 'punched',
  },
  hall: {
    wall: '#b85c48',
    band: '#c8c2b4',
    frame: '#d5cfc2',
    glass: '#314048',
    roof: '#8a463a',
    bay: 2.4,
    layout: 'clerestory',
    fullHeight: true,
  },
  shed: {
    wall: '#c5c1b8',
    band: '#a9a59c',
    frame: '#8e8b84',
    glass: '#8a938f',
    roof: '#9c9892',
    bay: 0.9,
    layout: 'corrugated',
    fullHeight: true,
  },
  container: {
    wall: '#e4dccb',
    band: '#c45c48',
    frame: '#3f6e8c',
    glass: '#8aa0ab',
    roof: '#b7b1a6',
    bay: 1.1,
    layout: 'container',
    fullHeight: true,
  },
  villa: {
    wall: '#7ea36a',
    band: '#6d9460',
    frame: '#4e6248',
    glass: '#243038',
    roof: '#5c6560',
    bay: 0.72,
    layout: 'tall',
  },
  school: {
    wall: '#c98468',
    band: '#d2c4ae',
    frame: '#cbb8a0',
    glass: '#314048',
    roof: '#946048',
    bay: 0.8,
    layout: 'punched',
  },
  shop: {
    wall: '#f4f1ea',
    band: '#2f6b4f',
    frame: '#d7d0c4',
    glass: '#dfe7ea',
    roof: '#e3ddd4',
    bay: 0.9,
    layout: 'shop',
    fullHeight: true,
  },
  quiet: {
    wall: '#cfc6ba',
    band: '#b7aea2',
    frame: '#a89f94',
    glass: '#aeb4b0',
    roof: '#b3aa9e',
    bay: 0.9,
    layout: 'punched',
  },
  pavilion: {
    wall: '#e5e0d6',
    band: '#d2cdc2',
    frame: '#bdb6aa',
    glass: '#c8c2b6',
    roof: '#d8d2c6',
    bay: 1.6,
    layout: 'blank',
    fullHeight: true,
  },
};

const NAMED = {
  圖資大樓: { levels: 11, style: 'glass', mark: 'piers', bay: 0.48, frame: '#f4efe6', band: '#e7e1d6' },
  行政大樓: { levels: 7, style: 'academic', mark: 'court', bay: 1.2 },
  電資大樓: { levels: 9, style: 'glass', mark: 'piers', bay: 0.7, wall: '#c98468' },
  學生活動中心: { levels: 6, style: 'academic', mark: 'court', wall: '#a85240', band: '#efe8dc', frame: '#f3eee4' },
  '海工館 & 通識中心': { levels: 6, style: 'academic', roof: '#7d4034', frame: '#efe6d8' },
  藝術大樓: { levels: 6, style: 'academic', wall: '#c9896c', roof: '#a86a48' },
  材料大樓: { levels: 6, style: 'lab', roof: '#6e3c34' },
  國際研究大樓: { levels: 6, style: 'glass', wall: '#d09078', bay: 0.9 },
  翠亨山莊: { levels: 6, style: 'dorm' },
  翠亨山莊H棟: { levels: 6, style: 'dorm', wall: '#b97858' },
  翠亨山莊L棟: { levels: 6, style: 'dorm', wall: '#d09a78' },
  社會科學與管理學院: { levels: 4, style: 'ribbon', roof: '#a85a42' },
  理工學院: { levels: 4, style: 'ribbon', wall: '#b5644e', roof: '#8a4638' },
  海洋資源館: { levels: 4, style: 'ribbon', wall: '#c47058', roof: '#9a5844' },
  武嶺一村: { levels: 4, style: 'dorm' },
  武嶺二村: { levels: 4, style: 'dorm', wall: '#d09a74' },
  武嶺三村: { levels: 4, style: 'dorm', wall: '#b97860' },
  武嶺四村: { levels: 4, style: 'dorm', wall: '#c48a6e' },
  男生宿舍: { levels: 4, style: 'dorm', roof: '#8d5344' },
  職員宿舍: { levels: 4, style: 'staff' },
  理工大樓: { levels: 4, style: 'lab' },
  化學館: { levels: 4, style: 'lab', wall: '#b85e4e' },
  物理館: { levels: 4, style: 'lab', wall: '#a04e44', roof: '#7a4036' },
  生科館: { levels: 4, style: 'lab', wall: '#c07058' },
  逸仙館: { levels: 4, style: 'hall', mark: 'colonnade' },
  海洋科學學院: { levels: 3, style: 'ribbon', wall: '#d08a72', roof: '#b06850' },
  中山大學體育館: { levels: 3, style: 'hall', floor: 0.42, roof: '#b7aea2', wall: '#c46a52' },
  '蔣介石行館（蔣公行館）西灣藝廊': { levels: 2, style: 'villa' },
  國立中山大學附設高雄市私立幼兒園: { levels: 2, style: 'school' },
  西子灣沙灘會館: {
    levels: 2,
    style: 'quiet',
    wall: '#f7f4ee',
    band: '#2f6f9a',
    frame: '#e7e1d6',
    glass: '#d5e4ef',
    roof: '#3d7eae',
  },
  對面共同藝文空間: { levels: 2, style: 'academic' },
  造波池: { height: 0.62, style: 'shed' },
  中山貨櫃創業基地: { height: 0.34, style: 'container' },
  '7-Eleven': { height: 0.4, style: 'shop' },
  中華民國國徽: { height: 0.46, style: 'pavilion' },
  臺灣港務公司高雄港分公司: { levels: 3, style: 'quiet' },
};

function finish(spec) {
  const style = BUILDING_STYLES[spec.style] || BUILDING_STYLES.academic;
  const floor = spec.floor || FLOOR;
  const height = spec.height || spec.levels * floor;
  return {
    ...style,
    wall: spec.wall || style.wall,
    band: spec.band || style.band,
    frame: spec.frame || style.frame,
    glass: spec.glass || style.glass,
    roof: spec.roof || style.roof,
    mark: spec.mark || '',
    kind: spec.style || 'academic',
    levels: spec.levels || null,
    floor: style.fullHeight ? height : floor,
    height,
    bay: spec.bay || style.bay,
  };
}

function guessFromFootprint(building) {
  const span = Math.max(building.size[0], building.size[2]);
  const other = Math.min(building.size[0], building.size[2]);
  if (span < 1.3) return { height: 0.4, style: 'shed' };
  if (span < 2.4) return { levels: 2, style: 'quiet' };
  if (span > other * 3 && span > 4) return { levels: 4, style: 'ribbon' };
  if (span * other > 22) return { levels: 5, style: 'academic' };
  return { levels: 4, style: 'academic' };
}

export function inBackdropDistrict(x, z) {
  return x > 78 && z > 40;
}

export function buildingLook(building) {
  const [x, z] = building.position || [0, 0];
  const named = NAMED[building.place];
  if (!named && building.listed === false && inBackdropDistrict(x, z)) {
    return finish({
      ...guessFromFootprint(building),
      wall: '#d4cdc2',
      band: '#c3bcb0',
      frame: '#b3ac9f',
      glass: '#c9cdc8',
      roof: '#b6b0a4',
    });
  }
  return finish(named || guessFromFootprint(building));
}
