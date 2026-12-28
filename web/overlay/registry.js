// type 字符串 -> 部件工厂。与 hwobs/widgets.py 的注册表以 type 为契约：
// 那边登记默认几何与校验，这边负责渲染；两边都不允许出现第三份遍历。
// 新增部件 = 在 widgets.py 登记 + 在这里加一个工厂 import，两处即可。

import { makeCards } from './widgets/cards.js';
import { makeChips } from './widgets/chips.js';
import { makeText } from './widgets/text.js';
import { makeStat } from './widgets/stat.js';
import { makeProgress } from './widgets/progress.js';
import { makeHtml } from './widgets/html.js';
import { makeGauge } from './widgets/gauge.js';
import { makeSpark } from './widgets/spark.js';
import { makeBars } from './widgets/bars.js';
import { makePanel } from './widgets/panel.js';
import { makeValue } from './widgets/value.js';
import { makeIcon } from './widgets/icon.js';
import { makeImage } from './widgets/image.js';
import { makeDivider } from './widgets/divider.js';
import { makeBadge } from './widgets/badge.js';
import { makeLight } from './widgets/light.js';
import { makeStackbar } from './widgets/stackbar.js';
import { makeDynIcon } from './widgets/dynicon.js';
import { makeTable } from './widgets/table.js';

import { makeClock } from './widgets/clock.js';
import { makeTrend } from './widgets/trend.js';
import { makeSegments } from './widgets/segments.js';
import { makeRange } from './widgets/range.js';
import { makeMatrix } from './widgets/matrix.js';
import { makeMeter } from './widgets/meter.js';
import { makeFrame } from './widgets/frame.js';
import { makeMultispark } from './widgets/multispark.js';
import { makeDisks } from './widgets/disks.js';
import { makeTimer } from './widgets/timer.js';
import { makeAlertbar } from './widgets/alertbar.js';
import { makeLiquid } from './widgets/liquid.js';
import { makeNeedle } from './widgets/needle.js';
import { makeRadar } from './widgets/radar.js';
import { makeCores } from './widgets/cores.js';
import { makeSpectrum } from './widgets/spectrum.js';
import { makeOrbit } from './widgets/orbit.js';
import { makeRings } from './widgets/rings.js';
import { makeSeven } from './widgets/seven.js';
import { makeTicker } from './widgets/ticker.js';
import { makeFan } from './widgets/fan.js';
import { makeCurve } from './widgets/curve.js';
export const WIDGET_TYPES = {
  curve: makeCurve,
  liquid: makeLiquid,
  needle: makeNeedle,
  radar: makeRadar,
  cores: makeCores,
  spectrum: makeSpectrum,
  orbit: makeOrbit,
  rings: makeRings,
  seven: makeSeven,
  ticker: makeTicker,
  fan: makeFan,
  range: makeRange,
  segments: makeSegments,
  trend: makeTrend,
  clock: makeClock,
  matrix: makeMatrix, meter: makeMeter, frame: makeFrame,
  multispark: makeMultispark,
  disks: makeDisks,
  timer: makeTimer,
  alertbar: makeAlertbar,
  cards: makeCards, chips: makeChips, text: makeText,
  stat: makeStat, progress: makeProgress, html: makeHtml,
  gauge: makeGauge, spark: makeSpark, panel: makePanel, value: makeValue,
  icon: makeIcon, image: makeImage, divider: makeDivider, badge: makeBadge,
  bars: makeBars, light: makeLight, stackbar: makeStackbar, dynicon: makeDynIcon,
  table: makeTable,
};
