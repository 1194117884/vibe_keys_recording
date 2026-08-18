import type { KeySummary } from "./aggregation";
import { formatPercent, type KeyboardInsights } from "./insights";

export const SHARE_CARD_WIDTH = 1200;
export const SHARE_CARD_HEIGHT = 630;

export interface ShareCardModel {
  rangeLabel: string;
  headline: string;
  detail: string;
  handBalance: string;
  busiestFinger: string;
  sleepyKey: string;
  totalLine?: string;
  kingLine?: string;
}

export function buildShareCardModel(
  rangeLabel: string,
  summary: KeySummary,
  insights: KeyboardInsights,
  showAbsoluteCounts = false,
): ShareCardModel {
  const base = {
    rangeLabel: `${rangeLabel}键出没战报`,
    headline: insights.headline,
    detail: insights.detail,
    handBalance: `左手 ${formatPercent(insights.leftShare)} · 右手 ${formatPercent(insights.rightShare)}`,
    busiestFinger: `最忙手指 · ${insights.busiestFinger?.label ?? "等待出没"}`,
    sleepyKey: `冬眠地鼠 · ${insights.sleepyKey?.key ?? "等待出没"}`,
  };

  if (!showAbsoluteCounts) return base;
  return {
    ...base,
    totalLine: `共敲击 ${summary.total.toLocaleString()} 次`,
    kingLine: `鼠王 ${summary.busiestKey} · ${summary.busiestCount.toLocaleString()} 次`,
  };
}

export function renderShareCard(canvas: HTMLCanvasElement, model: ShareCardModel): void {
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前环境无法生成分享图片");

  context.fillStyle = "#f3f0e7";
  context.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
  context.fillStyle = "#dfe9c9";
  context.beginPath();
  context.arc(1080, 75, 240, 0, Math.PI * 2);
  context.fill();

  drawMoleboardMark(context, 88, 70);
  context.fillStyle = "#24271f";
  context.font = '700 30px system-ui, "PingFang SC", sans-serif';
  context.fillText("Moleboard", 157, 91);
  context.fillStyle = "#73786b";
  context.font = '600 18px system-ui, "PingFang SC", sans-serif';
  context.fillText("键出没 · 只分享你选择的统计", 157, 120);

  context.fillStyle = "#77805f";
  context.font = '600 17px ui-monospace, monospace';
  context.fillText(model.rangeLabel.toUpperCase(), 88, 195);
  context.fillStyle = "#24271f";
  context.font = '800 58px system-ui, "PingFang SC", sans-serif';
  context.fillText(model.headline, 88, 272);
  context.fillStyle = "#68705e";
  context.font = '500 24px system-ui, "PingFang SC", sans-serif';
  context.fillText(model.detail, 90, 316);

  drawPill(context, 88, 372, 295, model.handBalance);
  drawPill(context, 401, 372, 295, model.busiestFinger);
  drawPill(context, 714, 372, 295, model.sleepyKey);

  if (model.totalLine || model.kingLine) {
    context.fillStyle = "#24271f";
    context.font = '700 23px ui-monospace, "PingFang SC", monospace';
    context.fillText([model.totalLine, model.kingLine].filter(Boolean).join("   "), 90, 500);
  }

  context.fillStyle = "#85887c";
  context.font = '500 17px system-ui, "PingFang SC", sans-serif';
  context.fillText("负荷为本地规则估算，不是医疗诊断 · 图片在设备本地生成", 90, 558);
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("生成 PNG 失败")), "image/png");
  });
}

function drawPill(context: CanvasRenderingContext2D, x: number, y: number, width: number, label: string) {
  context.fillStyle = "rgba(255, 255, 255, .72)";
  context.beginPath();
  context.roundRect(x, y, width, 76, 18);
  context.fill();
  context.strokeStyle = "#d1d3c5";
  context.stroke();
  context.fillStyle = "#42483c";
  context.font = '700 20px system-ui, "PingFang SC", sans-serif';
  context.fillText(label, x + 22, y + 47);
}

function drawMoleboardMark(context: CanvasRenderingContext2D, x: number, y: number) {
  context.fillStyle = "#69513a";
  context.beginPath();
  context.ellipse(x + 31, y + 57, 30, 8, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#a77750";
  context.beginPath();
  context.arc(x + 31, y + 38, 20, Math.PI, 0);
  context.lineTo(x + 51, y + 56);
  context.lineTo(x + 11, y + 56);
  context.closePath();
  context.fill();
  context.save();
  context.translate(x + 2, y);
  context.rotate(-0.12);
  context.fillStyle = "#cad8a6";
  context.strokeStyle = "#282b25";
  context.lineWidth = 5;
  context.beginPath();
  context.roundRect(0, 0, 58, 25, 5);
  context.fill();
  context.stroke();
  context.restore();
}
