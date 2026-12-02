/**
 * 西子灣建物的樓層與立面。有出處的樓層才寫死。
 * 樓層來源：校安組樓層平面圖、OpenStreetMap building:levels、
 * 校方新聞與校區圖。沒有出處的未命名輪廓才用輪廓大小估計。
 * 1 層高預設 0.36（3.6 公尺）。
 */

const FLOOR = 0.36;

export const BUILDING_STYLES = {
  academic: {
    wall: '#f3f0e8',
    band: '#e3ddd2',
    frame: '#cfc6b8',
    glass: '#8ea6b4',
    roof: '#ddd6cb',
    bay: 0.84,
    layout: 'punched',
  },
  ribbon: {
    wall: '#f7f4ee',
    band: '#d9d3c6',
    frame: '#c8c0b2',
    glass: '#7f9aab',
    roof: '#e4ddd2',
    bay: 1.6,
    layout: 'ribbon',
  },
  glass: {
    wall: '#f4f6f5',
    band: '#d5dbdf',
    frame: '#c5ced4',
    glass: '#6d8fa6',
    roof: '#e6eaec',
    bay: 1.15,
    layout: 'curtain',
  },
  lab: {
    wall: '#e8e4db',
    band: '#d4cfc4',
    frame: '#bdb6aa',
    glass: '#8d9aa3',
    roof: '#d5cfc4',
    bay: 0.62,
    layout: 'narrow',
  },
  dorm: {
    wall: '#f0e2cf',
    band: '#c9b49a',
    frame: '#b7a48c',
    glass: '#9a8f84',
    roof: '#dccbb6',
    bay: 0.4,
    layout: 'dorm',
  },
  staff: {
    wall: '#e7dccb',
    band: '#cbbba4',
    frame: '#b5a58f',
    glass: '#8f9aa0',
    roof: '#d5c6b2',
    bay: 0.55,
    layout: 'punched',
  },
  hall: {
    wall: '#e7e9ea',
    band: '#d0d4d6',
    frame: '#b7bec2',
    glass: '#9aafba',
    roof: '#c5cace',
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
    wall: '#f6f0e2',
    band: '#e6dcc8',
    frame: '#d2c4ae',
    glass: '#a9c0c4',
    roof: '#5e574f',
    bay: 0.72,
    layout: 'tall',
  },
  school: {
    wall: '#f6edd9',
    band: '#e4d3b0',
    frame: '#c9b48a',
    glass: '#9eb8c0',
    roof: '#c4a36a',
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
  圖資大樓: { levels: 11, style: 'glass' },
  行政大樓: { levels: 7, style: 'academic' },
  電資大樓: { levels: 9, style: 'glass' },
  學生活動中心: { levels: 6, style: 'academic' },
  '海工館 & 通識中心': { levels: 6, style: 'academic' },
  藝術大樓: { levels: 6, style: 'academic' },
  材料大樓: { levels: 6, style: 'lab' },
  國際研究大樓: { levels: 6, style: 'glass' },
  翠亨山莊: { levels: 6, style: 'dorm' },
  翠亨山莊H棟: { levels: 6, style: 'dorm' },
  翠亨山莊L棟: { levels: 6, style: 'dorm' },
  社會科學與管理學院: { levels: 4, style: 'ribbon' },
  理工學院: { levels: 4, style: 'ribbon' },
  海洋資源館: { levels: 4, style: 'ribbon' },
  武嶺一村: { levels: 4, style: 'dorm' },
  武嶺二村: { levels: 4, style: 'dorm' },
  武嶺三村: { levels: 4, style: 'dorm' },
  武嶺四村: { levels: 4, style: 'dorm' },
  男生宿舍: { levels: 4, style: 'dorm' },
  職員宿舍: { levels: 4, style: 'staff' },
  理工大樓: { levels: 4, style: 'lab' },
  化學館: { levels: 4, style: 'lab' },
  物理館: { levels: 4, style: 'lab' },
  生科館: { levels: 4, style: 'lab' },
  逸仙館: { levels: 4, style: 'hall' },
  海洋科學學院: { levels: 3, style: 'ribbon' },
  中山大學體育館: { levels: 3, style: 'hall', floor: 0.42 },
  '蔣介石行館（蔣公行館）西灣藝廊': { levels: 2, style: 'villa' },
  國立中山大學附設高雄市私立幼兒園: { levels: 2, style: 'school' },
  西子灣沙灘會館: { levels: 2, style: 'quiet' },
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

export function buildingLook(building) {
  return finish(NAMED[building.place] || guessFromFootprint(building));
}
