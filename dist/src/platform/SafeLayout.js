/**
 * 抖音小站容器安全区 + avoidAreas 对称居中避让布局器（兼容独立 H5 / X 网页版）
 * ==============================================================================
 * 严格遵循 douyin-interact-bridge-skill references/container.md §3.1：
 *   1. 背景与游戏主舞台 100% 铺满视口（750 x H），绝不画中画或留黑边；
 *   2. 展示类 UI（标题、进度条、结算卡）按所在纵向区间 [yTop, yBottom] 计算对称可用宽 2 * min(cx - sL, sR - cx)，
 *      既避开 Feed 右侧互动列 avoidAreas，又严格保持水平居中不左偏；
 *   3. 交互按钮完整落入 safeArea 并避开所有 avoidAreas。
 */

export function computeSafeRegions(W, H, snapshot, scene = 'detail', isDyHost = false) {
  const isFeed = scene === 'feed';
  // 独立浏览器 / X 网页版（非抖音宿主且无注入快照）：全视口安全区，仅留舒服边距
  if (!isDyHost && !(snapshot && snapshot.safeArea)) {
    return {
      W, H, scene,
      safe: { left: 16, top: 18, right: W - 16, bottom: H - 24 },
      avoids: [],
      safeTop: 18,
      safeBottom: H - 24,
    };
  }

  const devW = Math.max(1, (snapshot && snapshot.deviceW) || 390);
  const devH = Math.max(1, (snapshot && snapshot.deviceH) || 844);
  const kx = W / devW;
  const ky = H / devH;

  let safe;
  if (snapshot && snapshot.safeArea) {
    const sa = snapshot.safeArea;
    safe = {
      left: Math.max(0, Math.round((sa.left || 0) * kx)),
      top: Math.max(0, Math.round((sa.top || 0) * ky)),
      right: Math.min(W, Math.round((sa.right || devW) * kx)),
      bottom: Math.min(H, Math.round((sa.bottom || devH) * ky)),
    };
  } else {
    // 缺宿主快照时按官方规范对称保守留边
    const side = isFeed ? 0.16 : 0.08;
    safe = {
      left: Math.round(W * side),
      top: Math.round(H * 0.11),
      right: Math.round(W * (1 - side)),
      bottom: Math.round(H * (isFeed ? 0.78 : 0.92)),
    };
  }

  const avoids = [];
  for (const av of (snapshot && snapshot.avoidAreas) || []) {
    if (!av) continue;
    const l = Math.round((av.left ?? av.x ?? 0) * kx);
    const t = Math.round((av.top ?? av.y ?? 0) * ky);
    const r = Math.round(((av.right != null ? av.right : (av.x || 0) + (av.width || 0))) * kx);
    const b = Math.round(((av.bottom != null ? av.bottom : (av.y || 0) + (av.height || 0))) * ky);
    if (r > l && b > t) avoids.push({ left: l, top: t, right: r, bottom: b });
  }

  return {
    W, H, scene,
    safe,
    avoids,
    safeTop: safe.top,
    safeBottom: safe.bottom,
  };
}

/** 计算给定纵向区间 [yTop, yBottom] 的水平居中对称安全宽带 */
export function centeredBand(regions, yTop, yBottom, pad = 12) {
  const { W, safe, avoids } = regions;
  const cx = W * 0.5;
  let sL = Math.max(pad, safe.left);
  let sR = Math.min(W - pad, safe.right);

  for (const av of avoids) {
    if (av.bottom <= yTop || av.top >= yBottom) continue;
    // 右侧局部避让区（如抖音右侧头像/点赞列）
    if (av.left >= cx && av.left - pad < sR) sR = Math.max(cx + 80, av.left - pad);
    // 左侧局部避让区
    if (av.right <= cx && av.right + pad > sL) sL = Math.min(cx - 80, av.right + pad);
  }
  const half = Math.max(120, Math.min(cx - sL, sR - cx));
  return {
    cx,
    left: cx - half,
    right: cx + half,
    width: half * 2,
  };
}

/** 判断自由点击坐标是否落在有效交互区内（排除宿主 avoidAreas） */
export function isPointInteractive(regions, pt) {
  if (!pt) return false;
  for (const av of regions.avoids || []) {
    if (pt.x >= av.left && pt.x <= av.right && pt.y >= av.top && pt.y <= av.bottom) return false;
  }
  return true;
}
