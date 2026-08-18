import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { save } from "@tauri-apps/plugin-dialog";
import {
  isPermissionGranted as isNotificationPermissionGranted,
  requestPermission as requestNotificationPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { useEffect, useMemo, useRef, useState } from "react";
import { analyzeAchievements } from "./lib/achievements";
import { addKeyPress, heatLevel, summarize, type KeyCounts } from "./lib/aggregation";
import { animationsEnabled, parseAnimationMode, type AnimationMode } from "./lib/animation";
import {
  BETA_METRICS_ENABLED_KEY,
  BETA_METRICS_STATE_KEY,
  buildBetaMetricsReport,
  createBetaMetricsState,
  parseBetaMetricsState,
  recordActiveDay,
  recordReportView,
  type BetaMetricsState,
} from "./lib/beta-metrics";
import { analyzeInsights, formatPercent } from "./lib/insights";
import {
  CUSTOM_LAYOUT_STORAGE_KEY,
  DEFAULT_CUSTOM_LAYOUT,
  KEYBOARD_LAYOUT_STORAGE_KEY,
  parseCustomLayout,
  parseKeyboardLayoutId,
  resolveKeyboardLayout,
  type KeyboardLayoutId,
} from "./lib/keyboard";
import {
  buildBrowserExport,
  collectionConsent,
  COLLECTION_CONSENT_STORAGE_KEY,
  onboardingComplete,
  ONBOARDING_STORAGE_KEY,
  type ExportFormat,
} from "./lib/privacy";
import { buildShareCardModel, canvasToPng, renderShareCard } from "./lib/share-card";
import { rankShortcuts } from "./lib/shortcuts";
import {
  buildWeeklyNotification,
  shouldSendWeeklyReport,
  WEEKLY_NOTIFICATION_ENABLED_KEY,
  WEEKLY_NOTIFICATION_LAST_SENT_KEY,
  weeklyPeriodId,
} from "./lib/weekly-report";
import moleHitImage from "../src-tauri/icons/my_design/hd_image_hit.png";
import moleIdleImage from "../src-tauri/icons/my_design/hd_image_idle.png";
import statusHitImage from "../src-tauri/icons/my_design/status_bar_hit.png";
import statusIdleImage from "../src-tauri/icons/my_design/status_bar_idle.png";

type PermissionStatus = "granted" | "required" | "unsupported";

interface StatisticsSnapshot {
  counts: KeyCounts;
  shortcuts: KeyCounts;
  total: number;
  paused: boolean;
  permission: PermissionStatus;
}

type TimeRange = "today" | "7d" | "30d" | "all";

interface HistoricalStatistics {
  counts: KeyCounts;
  shortcuts: KeyCounts;
  hourlyTotals: Record<string, number>;
  total: number;
}

const RANGE_LABELS: Record<TimeRange, string> = {
  today: "今天",
  "7d": "7 天",
  "30d": "30 天",
  all: "全部",
};

const EMPTY_HISTORY: HistoricalStatistics = {
  counts: {},
  shortcuts: {},
  hourlyTotals: {},
  total: 0,
};

export default function App() {
  const nativeRuntime = isTauri();
  const [onboardingSeenAtLaunch] = useState(() =>
    onboardingComplete(localStorage.getItem(ONBOARDING_STORAGE_KEY)),
  );
  const [collectionConsentedAtLaunch] = useState(() =>
    collectionConsent(localStorage.getItem(COLLECTION_CONSENT_STORAGE_KEY)),
  );
  const [counts, setCounts] = useState<KeyCounts>(
    nativeRuntime ? {} : { Space: 2841, E: 1920, Backspace: 731, A: 1520 },
  );
  const [shortcuts, setShortcuts] = useState<KeyCounts>(
    nativeRuntime ? {} : { copy: 128, paste: 94, undo: 32, switch_app: 21 },
  );
  const [isWhacked, setIsWhacked] = useState(false);
  const [paused, setPaused] = useState(nativeRuntime);
  const [permission, setPermission] = useState<PermissionStatus>(nativeRuntime ? "required" : "granted");
  const [selectedRange, setSelectedRange] = useState<TimeRange>("today");
  const [historicalCounts, setHistoricalCounts] = useState<KeyCounts>({});
  const [historicalShortcuts, setHistoricalShortcuts] = useState<KeyCounts>({});
  const [achievementHistory, setAchievementHistory] = useState<HistoricalStatistics>(EMPTY_HISTORY);
  const [includeCountsInShare, setIncludeCountsInShare] = useState(false);
  const [sharePreview, setSharePreview] = useState<{ url: string; blob: Blob } | null>(null);
  const [shareMessage, setShareMessage] = useState("");
  const [dataMessage, setDataMessage] = useState("");
  const [showPrivacyGuide, setShowPrivacyGuide] = useState(!onboardingSeenAtLaunch);
  const [showClearConfirmation, setShowClearConfirmation] = useState(false);
  const [animationMode, setAnimationMode] = useState<AnimationMode>(() =>
    parseAnimationMode(localStorage.getItem("moleboard.animation-mode")),
  );
  const [keyboardLayoutId, setKeyboardLayoutId] = useState<KeyboardLayoutId>(() =>
    parseKeyboardLayoutId(localStorage.getItem(KEYBOARD_LAYOUT_STORAGE_KEY)),
  );
  const [customLayoutSource, setCustomLayoutSource] = useState(() => {
    const saved = localStorage.getItem(CUSTOM_LAYOUT_STORAGE_KEY);
    return saved && parseCustomLayout(saved).layout ? saved : DEFAULT_CUSTOM_LAYOUT;
  });
  const [customLayoutDraft, setCustomLayoutDraft] = useState(customLayoutSource);
  const [layoutMessage, setLayoutMessage] = useState("");
  const [launchAtLogin, setLaunchAtLogin] = useState(false);
  const [launchAtLoginLoading, setLaunchAtLoginLoading] = useState(nativeRuntime);
  const [weeklyNotifications, setWeeklyNotifications] = useState(() =>
    nativeRuntime && localStorage.getItem(WEEKLY_NOTIFICATION_ENABLED_KEY) === "true",
  );
  const [weeklyNotificationLoading, setWeeklyNotificationLoading] = useState(false);
  const [betaMetricsEnabled, setBetaMetricsEnabled] = useState(() =>
    localStorage.getItem(BETA_METRICS_ENABLED_KEY) === "true",
  );
  const [betaMetricsState, setBetaMetricsState] = useState<BetaMetricsState | null>(() =>
    localStorage.getItem(BETA_METRICS_ENABLED_KEY) === "true"
      ? parseBetaMetricsState(localStorage.getItem(BETA_METRICS_STATE_KEY))
      : null,
  );
  const [showBetaMetricsPreview, setShowBetaMetricsPreview] = useState(false);
  const [systemPrefersReducedMotion, setSystemPrefersReducedMotion] = useState(false);
  const animationTimer = useRef(0);
  const achievementRefreshTimer = useRef(0);
  const achievementRefreshGeneration = useRef(0);
  const animationsEnabledRef = useRef(true);
  const previousTotal = useRef(0);
  const displayedCounts = selectedRange === "today" ? counts : historicalCounts;
  const displayedShortcuts = selectedRange === "today" ? shortcuts : historicalShortcuts;
  const summary = useMemo(() => summarize(displayedCounts), [displayedCounts]);
  const todayTotal = useMemo(() => summarize(counts).total, [counts]);
  const todayShortcutTotal = useMemo(
    () => Object.values(shortcuts).reduce((total, count) => total + count, 0),
    [shortcuts],
  );
  const insights = useMemo(() => analyzeInsights(displayedCounts), [displayedCounts]);
  const shortcutRanking = useMemo(() => rankShortcuts(displayedShortcuts), [displayedShortcuts]);
  const shareCard = useMemo(
    () => buildShareCardModel(RANGE_LABELS[selectedRange], summary, insights, includeCountsInShare),
    [includeCountsInShare, insights, selectedRange, summary],
  );
  const motionEnabled = animationsEnabled(animationMode, systemPrefersReducedMotion);
  const maximum = Math.max(...Object.values(displayedCounts), 0);
  const keyboardLayout = useMemo(
    () => resolveKeyboardLayout(keyboardLayoutId, customLayoutSource),
    [customLayoutSource, keyboardLayoutId],
  );
  const achievements = useMemo(() => {
    if (nativeRuntime) {
      return analyzeAchievements(
        achievementHistory.counts,
        achievementHistory.shortcuts,
        achievementHistory.hourlyTotals,
      );
    }
    const currentHour = Math.floor(Date.now() / 3_600_000) * 3_600;
    return analyzeAchievements(counts, shortcuts, { [currentHour]: todayTotal });
  }, [achievementHistory, counts, nativeRuntime, shortcuts, todayTotal]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setSystemPrefersReducedMotion(media.matches);
    updatePreference();
    media.addEventListener("change", updatePreference);
    return () => media.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    animationsEnabledRef.current = motionEnabled;
    localStorage.setItem("moleboard.animation-mode", animationMode);
    if (!motionEnabled) {
      window.clearTimeout(animationTimer.current);
      setIsWhacked(false);
    }
    if (nativeRuntime) {
      void invoke("set_animation_enabled", { enabled: motionEnabled }).catch((error) => {
        console.error("Could not update tray animation preference", error);
      });
    }
  }, [animationMode, motionEnabled, nativeRuntime]);

  useEffect(() => {
    setSharePreview((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
    setShareMessage("");
  }, [includeCountsInShare, selectedRange]);

  useEffect(() => () => {
    if (sharePreview) URL.revokeObjectURL(sharePreview.url);
  }, [sharePreview]);

  useEffect(() => {
    if (nativeRuntime) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || paused) return;
      setCounts((current) => addKeyPress(current, event.key));
      if (motionEnabled) {
        setIsWhacked(true);
        window.clearTimeout(animationTimer.current);
        animationTimer.current = window.setTimeout(() => setIsWhacked(false), 110);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(animationTimer.current);
    };
  }, [motionEnabled, nativeRuntime, paused]);

  useEffect(() => {
    if (!nativeRuntime) return;

    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    const applySnapshot = (snapshot: StatisticsSnapshot) => {
      if (snapshot.total > previousTotal.current && animationsEnabledRef.current) {
        setIsWhacked(true);
        window.clearTimeout(animationTimer.current);
        animationTimer.current = window.setTimeout(() => setIsWhacked(false), 110);
      }
      previousTotal.current = snapshot.total;
      setCounts(snapshot.counts);
      setShortcuts(snapshot.shortcuts);
      setPaused(snapshot.paused);
      setPermission(snapshot.permission);
    };

    void listen<StatisticsSnapshot>("statistics-snapshot", (event) => applySnapshot(event.payload))
      .then((stopListening) => {
        if (disposed) {
          stopListening();
          return;
        }
        unlisten = stopListening;
        return invoke<StatisticsSnapshot>("get_statistics").then(applySnapshot);
      });

    return () => {
      disposed = true;
      unlisten?.();
      window.clearTimeout(animationTimer.current);
    };
  }, [nativeRuntime]);

  useEffect(() => {
    if (!nativeRuntime || !onboardingSeenAtLaunch || !collectionConsentedAtLaunch) return;
    void invoke<StatisticsSnapshot>("set_collection_paused", { paused: false }).then((snapshot) => {
      setCounts(snapshot.counts);
      setShortcuts(snapshot.shortcuts);
      setPaused(snapshot.paused);
      setPermission(snapshot.permission);
    }).catch((error) => setDataMessage(`恢复统计失败：${String(error)}`));
  }, [collectionConsentedAtLaunch, nativeRuntime, onboardingSeenAtLaunch]);

  useEffect(() => {
    if (!betaMetricsEnabled) return;
    setBetaMetricsState((current) => {
      const updated = recordActiveDay(current ?? createBetaMetricsState(new Date()), new Date());
      localStorage.setItem(BETA_METRICS_STATE_KEY, JSON.stringify(updated));
      return updated;
    });
  }, [betaMetricsEnabled]);

  useEffect(() => {
    if (!nativeRuntime) return;
    void invoke<boolean>("get_launch_at_login_enabled")
      .then(setLaunchAtLogin)
      .catch((error) => setDataMessage(`读取登录启动设置失败：${String(error)}`))
      .finally(() => setLaunchAtLoginLoading(false));
  }, [nativeRuntime]);

  useEffect(() => {
    if (!nativeRuntime || !weeklyNotifications) return;
    let disposed = false;
    let checking = false;

    const checkWeeklyReport = async () => {
      if (checking || disposed) return;
      const now = new Date();
      if (!shouldSendWeeklyReport(
        true,
        localStorage.getItem(WEEKLY_NOTIFICATION_LAST_SENT_KEY),
        now,
      )) return;
      checking = true;
      try {
        if (!await isNotificationPermissionGranted()) {
          localStorage.removeItem(WEEKLY_NOTIFICATION_ENABLED_KEY);
          setWeeklyNotifications(false);
          setDataMessage("系统通知权限已关闭，每周键报通知也已停用。");
          return;
        }
        const statistics = await invoke<HistoricalStatistics>("get_historical_statistics", { range: "7d" });
        const copy = buildWeeklyNotification(statistics.counts);
        if (!copy || disposed) return;
        setSelectedRange("7d");
        setHistoricalCounts(statistics.counts);
        setHistoricalShortcuts(statistics.shortcuts);
        sendNotification({ ...copy, body: `${copy.body} 打开 Moleboard 查看完整键报。` });
        localStorage.setItem(WEEKLY_NOTIFICATION_LAST_SENT_KEY, weeklyPeriodId(now));
        setDataMessage("本周键报通知已从本机发出。");
      } catch (error) {
        if (!disposed) setDataMessage(`发送每周键报失败：${String(error)}`);
      } finally {
        checking = false;
      }
    };

    void checkWeeklyReport();
    const interval = window.setInterval(() => void checkWeeklyReport(), 15 * 60 * 1_000);
    return () => {
      disposed = true;
      window.clearInterval(interval);
    };
  }, [nativeRuntime, weeklyNotifications]);

  useEffect(() => {
    if (!nativeRuntime) return;
    window.clearTimeout(achievementRefreshTimer.current);
    const generation = ++achievementRefreshGeneration.current;
    achievementRefreshTimer.current = window.setTimeout(() => {
      void invoke<HistoricalStatistics>("get_historical_statistics", { range: "all" })
        .then((history) => {
          if (generation === achievementRefreshGeneration.current) setAchievementHistory(history);
        })
        .catch((error) => {
          if (generation === achievementRefreshGeneration.current) {
            setDataMessage(`读取成就进度失败：${String(error)}`);
          }
        });
    }, 800);
    return () => {
      window.clearTimeout(achievementRefreshTimer.current);
      if (generation === achievementRefreshGeneration.current) {
        achievementRefreshGeneration.current += 1;
      }
    };
  }, [nativeRuntime, todayShortcutTotal, todayTotal]);

  const toggleCollection = async () => {
    if (!nativeRuntime) {
      setPaused((current) => {
        if (current) localStorage.setItem(COLLECTION_CONSENT_STORAGE_KEY, "true");
        return !current;
      });
      return;
    }

    const snapshot = permission === "required"
      ? await invoke<StatisticsSnapshot>("request_input_permission")
      : await invoke<StatisticsSnapshot>("set_collection_paused", { paused: !paused });
    setCounts(snapshot.counts);
    setShortcuts(snapshot.shortcuts);
    setPaused(snapshot.paused);
    setPermission(snapshot.permission);
    if (!snapshot.paused) localStorage.setItem(COLLECTION_CONSENT_STORAGE_KEY, "true");
  };

  const selectRange = async (range: TimeRange) => {
    setSelectedRange(range);
    if (betaMetricsEnabled) {
      setBetaMetricsState((current) => {
        const updated = recordReportView(current ?? createBetaMetricsState(new Date()), range);
        localStorage.setItem(BETA_METRICS_STATE_KEY, JSON.stringify(updated));
        return updated;
      });
    }
    if (!nativeRuntime) {
      setHistoricalCounts(counts);
      setHistoricalShortcuts(shortcuts);
      return;
    }
    if (range !== "today") {
      const statistics = await invoke<HistoricalStatistics>("get_historical_statistics", { range });
      setHistoricalCounts(statistics.counts);
      setHistoricalShortcuts(statistics.shortcuts);
    }
  };

  const statusLabel = permission === "required" ? "需要权限" : paused ? "已暂停" : "正在统计";
  const rangeLabel = RANGE_LABELS[selectedRange];

  const generateSharePreview = async () => {
    try {
      const canvas = document.createElement("canvas");
      renderShareCard(canvas, shareCard);
      const blob = await canvasToPng(canvas);
      setSharePreview((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { blob, url: URL.createObjectURL(blob) };
      });
      setShareMessage("图片已在本地生成，确认后再保存。");
    } catch (error) {
      setShareMessage(`生成失败：${String(error)}`);
    }
  };

  const saveShareImage = async () => {
    if (!sharePreview) return;
    try {
      const fileName = `moleboard-${selectedRange}.png`;
      if (!nativeRuntime) {
        const link = document.createElement("a");
        link.href = sharePreview.url;
        link.download = fileName;
        link.click();
        setShareMessage("图片已保存到浏览器下载目录。");
        return;
      }

      const path = await save({
        defaultPath: fileName,
        filters: [{ name: "PNG 图片", extensions: ["png"] }],
      });
      if (!path) return;
      const pngPath = path.toLowerCase().endsWith(".png") ? path : `${path}.png`;
      const bytes = Array.from(new Uint8Array(await sharePreview.blob.arrayBuffer()));
      await invoke("save_share_image", { path: pngPath, bytes });
      setShareMessage("图片已保存到你选择的位置。");
    } catch (error) {
      setShareMessage(`保存失败：${String(error)}`);
    }
  };

  const finishPrivacyGuide = () => {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, "true");
    setShowPrivacyGuide(false);
  };

  const startFromPrivacyGuide = async () => {
    try {
      if (nativeRuntime) {
        const snapshot = permission === "required"
          ? await invoke<StatisticsSnapshot>("request_input_permission")
          : await invoke<StatisticsSnapshot>("set_collection_paused", { paused: false });
        setCounts(snapshot.counts);
        setShortcuts(snapshot.shortcuts);
        setPaused(snapshot.paused);
        setPermission(snapshot.permission);
      } else {
        setPaused(false);
      }
      localStorage.setItem(COLLECTION_CONSENT_STORAGE_KEY, "true");
    } catch (error) {
      setDataMessage(`启动统计失败：${String(error)}`);
    } finally {
      finishPrivacyGuide();
    }
  };

  const exportData = async (format: ExportFormat) => {
    try {
      const contents = nativeRuntime
        ? await invoke<string>("export_statistics", { format })
        : buildBrowserExport(counts, shortcuts, format);
      const fileName = `moleboard-data.${format}`;
      if (!nativeRuntime) {
        const blob = new Blob([contents], { type: format === "json" ? "application/json" : "text/csv" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
        setDataMessage(`${format.toUpperCase()} 已保存到浏览器下载目录。`);
        return;
      }

      const path = await save({
        defaultPath: fileName,
        filters: [{ name: `${format.toUpperCase()} 文件`, extensions: [format] }],
      });
      if (!path) return;
      const exportPath = path.toLowerCase().endsWith(`.${format}`) ? path : `${path}.${format}`;
      await invoke("save_statistics_export", { path: exportPath, contents, format });
      setDataMessage(`${format.toUpperCase()} 已保存到你选择的位置。`);
    } catch (error) {
      setDataMessage(`导出失败：${String(error)}`);
    }
  };

  const exportDiagnostics = async () => {
    if (!nativeRuntime) {
      setDataMessage("诊断包只能由 macOS／Windows 桌面版生成。");
      return;
    }
    try {
      let notificationPermission = "unavailable";
      try {
        notificationPermission = await isNotificationPermissionGranted() ? "granted" : "denied";
      } catch {
        // Permission probing is best-effort; the diagnostic uses a fixed status, never the error text.
      }
      const contents = await invoke<string>("get_diagnostic_report", {
        weeklyNotificationsEnabled: weeklyNotifications,
        notificationPermission,
      });
      const path = await save({
        defaultPath: "moleboard-diagnostics.json",
        filters: [{ name: "JSON 诊断包", extensions: ["json"] }],
      });
      if (!path) return;
      const exportPath = path.toLowerCase().endsWith(".json") ? path : `${path}.json`;
      await invoke("save_diagnostic_report", { path: exportPath, contents });
      setDataMessage("诊断包已保存；不含键位统计、输入内容、窗口信息或设备身份。");
    } catch (error) {
      setDataMessage(`诊断包导出失败：${String(error)}`);
    }
  };

  const updateBetaMetrics = (enabled: boolean) => {
    if (!enabled) {
      localStorage.removeItem(BETA_METRICS_ENABLED_KEY);
      localStorage.removeItem(BETA_METRICS_STATE_KEY);
      setBetaMetricsEnabled(false);
      setBetaMetricsState(null);
      setShowBetaMetricsPreview(false);
      setDataMessage("已退出 Beta 指标并清除本机指标状态；此前没有自动上传。");
      return;
    }
    const initial = createBetaMetricsState(new Date());
    localStorage.setItem(BETA_METRICS_ENABLED_KEY, "true");
    localStorage.setItem(BETA_METRICS_STATE_KEY, JSON.stringify(initial));
    setBetaMetricsState(initial);
    setBetaMetricsEnabled(true);
    setDataMessage("已加入隐私型 Beta 指标；数据只在本机聚合，导出前可完整查看。");
  };

  const exportBetaMetrics = async () => {
    if (!betaMetricsState) return;
    try {
      const contents = JSON.stringify(
        buildBetaMetricsReport(betaMetricsState, permission, new Date()),
        null,
        2,
      );
      const fileName = "moleboard-beta-metrics.json";
      if (!nativeRuntime) {
        const blob = new Blob([contents], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
      } else {
        const path = await save({
          defaultPath: fileName,
          filters: [{ name: "Beta 指标 JSON", extensions: ["json"] }],
        });
        if (!path) return;
        const exportPath = path.toLowerCase().endsWith(".json") ? path : `${path}.json`;
        await invoke("save_beta_metrics_report", { path: exportPath, contents });
      }
      setDataMessage("Beta 指标已保存到你选择的位置；应用不会自动上传这份文件。");
      setShowBetaMetricsPreview(false);
    } catch (error) {
      setDataMessage(`Beta 指标导出失败：${String(error)}`);
    }
  };

  const selectKeyboardLayout = (layoutId: KeyboardLayoutId) => {
    setKeyboardLayoutId(layoutId);
    localStorage.setItem(KEYBOARD_LAYOUT_STORAGE_KEY, layoutId);
    setLayoutMessage(layoutId === "custom" ? "自定义布局只改变键帽显示，不读取输入字符。" : "");
  };

  const saveCustomKeyboardLayout = () => {
    const result = parseCustomLayout(customLayoutDraft);
    if (!result.layout) {
      setLayoutMessage(result.error);
      return;
    }
    setCustomLayoutSource(customLayoutDraft);
    localStorage.setItem(CUSTOM_LAYOUT_STORAGE_KEY, customLayoutDraft);
    localStorage.setItem(KEYBOARD_LAYOUT_STORAGE_KEY, "custom");
    setKeyboardLayoutId("custom");
    setLayoutMessage("自定义布局已保存在本机；既有统计没有移动或复制。");
  };

  const clearAllData = async () => {
    try {
      achievementRefreshGeneration.current += 1;
      window.clearTimeout(achievementRefreshTimer.current);
      if (nativeRuntime) {
        const snapshot = await invoke<StatisticsSnapshot>("clear_statistics");
        setCounts(snapshot.counts);
        setShortcuts(snapshot.shortcuts);
        setPaused(snapshot.paused);
        setPermission(snapshot.permission);
      } else {
        setCounts({});
        setShortcuts({});
      }
      setHistoricalCounts({});
      setHistoricalShortcuts({});
      setAchievementHistory(EMPTY_HISTORY);
      localStorage.removeItem(BETA_METRICS_ENABLED_KEY);
      localStorage.removeItem(BETA_METRICS_STATE_KEY);
      setBetaMetricsEnabled(false);
      setBetaMetricsState(null);
      setShowBetaMetricsPreview(false);
      previousTotal.current = 0;
      setSharePreview((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return null;
      });
      setShareMessage("");
      setShowClearConfirmation(false);
      setDataMessage("全部本地统计已清除，当前与历史范围均已归零。");
    } catch (error) {
      setDataMessage(`清除失败：${String(error)}`);
    }
  };

  const updateLaunchAtLogin = async (enabled: boolean) => {
    if (!nativeRuntime) return;
    setLaunchAtLoginLoading(true);
    try {
      const verified = await invoke<boolean>("set_launch_at_login_enabled", { enabled });
      setLaunchAtLogin(verified);
      setDataMessage(verified
        ? "已开启登录时静默启动；Moleboard 会留在状态栏。"
        : "已关闭登录启动。手动打开 Moleboard 时仍会正常显示窗口。");
    } catch (error) {
      setDataMessage(`更新登录启动设置失败：${String(error)}`);
    } finally {
      setLaunchAtLoginLoading(false);
    }
  };

  const updateWeeklyNotifications = async (enabled: boolean) => {
    if (!nativeRuntime) return;
    if (!enabled) {
      localStorage.removeItem(WEEKLY_NOTIFICATION_ENABLED_KEY);
      setWeeklyNotifications(false);
      setDataMessage("已关闭每周键报通知；不会继续检查或发送。");
      return;
    }

    setWeeklyNotificationLoading(true);
    try {
      const granted = await isNotificationPermissionGranted()
        || await requestNotificationPermission() === "granted";
      if (!granted) {
        localStorage.removeItem(WEEKLY_NOTIFICATION_ENABLED_KEY);
        setWeeklyNotifications(false);
        setDataMessage("未获得系统通知权限，每周键报保持关闭。");
        return;
      }
      localStorage.setItem(WEEKLY_NOTIFICATION_ENABLED_KEY, "true");
      setWeeklyNotifications(true);
      setDataMessage("已开启每周键报；每周一 09:00 后由本机发送，错过会在下次启动补发。");
    } catch (error) {
      setDataMessage(`开启每周键报失败：${String(error)}`);
    } finally {
      setWeeklyNotificationLoading(false);
    }
  };

  const sendWeeklyTestNotification = async () => {
    if (!nativeRuntime || !weeklyNotifications) return;
    setWeeklyNotificationLoading(true);
    try {
      if (!await isNotificationPermissionGranted()) {
        localStorage.removeItem(WEEKLY_NOTIFICATION_ENABLED_KEY);
        setWeeklyNotifications(false);
        setDataMessage("系统通知权限已关闭，每周键报通知也已停用。");
        return;
      }
      const statistics = await invoke<HistoricalStatistics>("get_historical_statistics", { range: "7d" });
      setSelectedRange("7d");
      setHistoricalCounts(statistics.counts);
      setHistoricalShortcuts(statistics.shortcuts);
      sendNotification({
        title: "Moleboard 通知测试",
        body: "地鼠已经可以送达周报；打开 Moleboard 会显示 7 天键报。这次测试不会影响每周发送纪录。",
      });
      setDataMessage("测试通知已发出，不会占用本周键报名额。");
    } catch (error) {
      setDataMessage(`测试通知失败：${String(error)}`);
    } finally {
      setWeeklyNotificationLoading(false);
    }
  };

  return (
    <main className={motionEnabled ? "" : "motion-disabled"}>
      <header>
        <div className="brand">
          <MoleMark active={isWhacked} />
          <div><strong>Moleboard</strong><span>键出没</span></div>
        </div>
        <button className={`pause ${paused ? "is-paused" : ""}`} onClick={() => void toggleCollection()}>● {statusLabel}</button>
      </header>

      {permission === "required" && (
        <section className="permission-banner">
          <div><strong>允许输入监控，地鼠才能在其他应用中出没</strong><span>只统计物理键次数，不读取或保存输入内容。</span></div>
          <button onClick={() => void toggleCollection()}>授予权限</button>
        </section>
      )}

      <section className="hero">
        <div>
          <p className="eyebrow">{selectedRange === "today" ? "TODAY'S MOLE REPORT" : `${rangeLabel.toUpperCase()} MOLE REPORT`}</p>
          <h1>你敲键盘，<br />键盘敲地鼠。</h1>
          <p className="lede">现在随便按几个键，看看今天谁最忙。</p>
        </div>
        <div className="hero-mole"><MoleMark active={isWhacked} large /></div>
      </section>

      <section className="stats">
        <article><span>{rangeLabel}敲击</span><strong>{summary.total.toLocaleString()}</strong><small>次命中</small></article>
        <article><span>{rangeLabel}鼠王</span><strong>{summary.busiestKey}</strong><small>{summary.busiestCount.toLocaleString()} 次出没</small></article>
        <article><span>敲击状态</span><strong>{isWhacked ? "连击中" : "待机"}</strong><small>{isWhacked ? "地鼠正在挨拍" : "地鼠正在探头"}</small></article>
      </section>

      <section className="insights" aria-label={`${rangeLabel}趣味键报`}>
        <article className="report-card">
          <p className="eyebrow">MOLE INTELLIGENCE</p>
          <h2>{insights.headline}</h2>
          <p>{insights.detail}</p>
        </article>
        <article>
          <span>左右手分工</span>
          <strong>左 {formatPercent(insights.leftShare)} · 右 {formatPercent(insights.rightShare)}</strong>
          <div className="hand-balance" role="img" aria-label={`左手 ${formatPercent(insights.leftShare)}，右手 ${formatPercent(insights.rightShare)}`}>
            <i style={{ width: formatPercent(insights.leftShare) }} />
          </div>
        </article>
        <article>
          <span>最忙手指</span>
          <strong>{insights.busiestFinger?.label ?? "—"}</strong>
          <small>{insights.busiestFinger ? `${insights.busiestFinger.load.toLocaleString()} 负荷分` : "等待首次敲击"}</small>
        </article>
        <article>
          <span>冬眠地鼠</span>
          <strong>{insights.sleepyKey?.key ?? "—"}</strong>
          <small>{insights.sleepyKey ? `${insights.sleepyKey.count.toLocaleString()} 次出没` : "还没有统计数据"}</small>
        </article>
      </section>
      <p className="load-note">负荷分按键位距离、使用频次与手指系数估算，仅供趣味参考，不是医疗诊断。</p>

      <section className="shortcut-card" aria-label={`${rangeLabel}快捷键搭档`}>
        <div>
          <p className="eyebrow">SHORTCUT SIDEKICKS</p>
          <h2>快捷键搭档</h2>
          <p>只统计十种审核过的常用组合；其他组合立即丢弃。</p>
        </div>
        <div className="shortcut-ranking">
          {shortcutRanking.length > 0 ? shortcutRanking.slice(0, 3).map((shortcut, index) => (
            <article key={shortcut.id}>
              <span>#{index + 1} · {shortcut.label}</span>
              <strong>{shortcut.keys}</strong>
              <small>{shortcut.count.toLocaleString()} 次搭档</small>
            </article>
          )) : (
            <div className="shortcut-empty"><strong>搭档还没碰头</strong><span>快捷键从本版本上线后开始统计，不会反推历史输入。</span></div>
          )}
        </div>
      </section>

      <section className="achievement-card" aria-label="地鼠成就与连续纪录">
        <div className="achievement-heading">
          <div>
            <p className="eyebrow">BURROW BADGES</p>
            <h2>地鼠成就</h2>
            <p>只由本机聚合计算；清除数据后一起重新冬眠。</p>
          </div>
          <div className="streak-summary">
            <article><span>当前连续</span><strong>{achievements.streak.current}</strong><small>天</small></article>
            <article><span>最佳连续</span><strong>{achievements.streak.best}</strong><small>天</small></article>
            <article><span>已解锁</span><strong>{achievements.unlockedCount}</strong><small>/ {achievements.achievements.length}</small></article>
          </div>
        </div>
        <div className="achievement-grid">
          {achievements.achievements.map((achievement) => (
            <article className={achievement.unlocked ? "is-unlocked" : ""} key={achievement.id}>
              <div className="badge-icon" aria-hidden="true">{achievement.unlocked ? achievement.icon : "?"}</div>
              <div className="badge-copy">
                <span>{achievement.unlocked ? "已解锁" : "冬眠中"}</span>
                <strong>{achievement.name}</strong>
                <p>{achievement.description}</p>
                <div
                  className="badge-progress"
                  role="progressbar"
                  aria-label={`${achievement.name}：${achievement.progressLabel}`}
                  aria-valuemin={0}
                  aria-valuemax={achievement.target}
                  aria-valuenow={achievement.current}
                >
                  <i style={{ width: `${achievement.current / achievement.target * 100}%` }} />
                </div>
                <small>{achievement.progressLabel}</small>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="keyboard-card">
        <div className="section-title">
          <div><p className="eyebrow">BURROW MAP</p><h2>地鼠出没地图</h2></div>
          <div className="keyboard-controls">
            <label className="layout-picker">
              <span>键盘布局</span>
              <select
                value={keyboardLayoutId}
                onChange={(event) => selectKeyboardLayout(event.target.value as KeyboardLayoutId)}
                aria-label="键盘布局"
              >
                <option value="ansi">ANSI</option>
                <option value="iso">ISO</option>
                <option value="jis">JIS</option>
                <option value="custom">自定义</option>
              </select>
            </label>
            <div className="range-picker" aria-label="统计时间范围">
              {(Object.keys(RANGE_LABELS) as TimeRange[]).map((range) => (
                <button className={selectedRange === range ? "is-active" : ""} onClick={() => void selectRange(range)} key={range}>{RANGE_LABELS[range]}</button>
              ))}
            </div>
          </div>
        </div>
        {keyboardLayoutId === "custom" && (
          <div className="custom-layout-editor">
            <label htmlFor="custom-layout-source">每行一个键盘行，用空格分隔固定键 ID；可用 <code>Q='</code> 设置短键帽标签。</label>
            <textarea
              id="custom-layout-source"
              value={customLayoutDraft}
              maxLength={2000}
              spellCheck={false}
              onChange={(event) => setCustomLayoutDraft(event.target.value)}
            />
            <div>
              <small>最多 6 行、每行 24 键；未知键 ID 不会保存。</small>
              <button onClick={saveCustomKeyboardLayout}>应用自定义布局</button>
            </div>
            {layoutMessage && <p aria-live="polite">{layoutMessage}</p>}
          </div>
        )}
        <div className={`keyboard keyboard-layout-${keyboardLayout.id}`}>
          {keyboardLayout.rows.map((row, rowIndex) => (
            <div className="key-row" key={rowIndex}>
              {row.map((key, keyIndex) => {
                const count = displayedCounts[key.id] ?? 0;
                const level = heatLevel(count, maximum);
                const keyClass = key.id.toLowerCase().replace(/[^a-z0-9]+/g, "-");
                return <div className={`key heat-${level} key-${keyClass}`} title={key.label === key.id ? undefined : key.id} key={`${key.id}-${keyIndex}`}><b>{key.label}</b>{count > 0 && <em>{count}</em>}</div>;
              })}
            </div>
          ))}
        </div>
        <p className="privacy">只记录聚合次数，不保存按键顺序或输入内容。</p>
      </section>

      <section className="tools-card">
        <div className="tool-copy">
          <p className="eyebrow">SHARE WITHOUT OVERSHARING</p>
          <h2>把键报带走，数据留在本地</h2>
          <p>分享图不会包含用户名、设备名、使用过的应用或精确时段。</p>
          <label className="privacy-toggle">
            <input
              type="checkbox"
              checked={includeCountsInShare}
              onChange={(event) => setIncludeCountsInShare(event.target.checked)}
            />
            <span><b>显示绝对次数</b><small>默认关闭；开启后图片会显示总敲击和鼠王次数。</small></span>
          </label>
          <div className="tool-actions">
            <button onClick={() => void generateSharePreview()}>生成战报图片</button>
            <button className="secondary" disabled={!sharePreview} onClick={() => void saveShareImage()}>保存 PNG</button>
          </div>
          <p className="share-status" aria-live="polite">{shareMessage}</p>
        </div>
        <div className="share-preview">
          {sharePreview
            ? <img src={sharePreview.url} alt={`${rangeLabel}键出没分享图预览`} />
            : <div><MoleMark active={false} /><strong>分享图预览</strong><span>先生成，再决定是否保存</span></div>}
        </div>
        <div className="motion-setting">
          <span>敲击动画</span>
          <select value={animationMode} onChange={(event) => setAnimationMode(parseAnimationMode(event.target.value))} aria-label="敲击动画偏好">
            <option value="system">跟随系统</option>
            <option value="on">始终开启</option>
            <option value="off">始终关闭</option>
          </select>
          <small>{motionEnabled ? "窗口与状态栏会回应敲击" : "窗口与状态栏动画已停止"}</small>
        </div>
      </section>

      <section className="data-card" aria-label="隐私与数据管理">
        <div>
          <p className="eyebrow">YOUR DATA, YOUR BURROW</p>
          <h2>隐私与数据</h2>
          <p>SQLite 小时聚合 · 仅在本机 · 没有账号或网络同步</p>
          <label className="launch-toggle">
            <input
              type="checkbox"
              checked={launchAtLogin}
              disabled={!nativeRuntime || launchAtLoginLoading}
              onChange={(event) => void updateLaunchAtLogin(event.target.checked)}
            />
            <span>
              <b>登录时静默启动</b>
              <small>默认关闭；开启后不会弹出主窗口，可从状态栏随时打开或退出。</small>
            </span>
          </label>
          <div className="weekly-notification-setting">
            <label className="launch-toggle">
              <input
                type="checkbox"
                checked={weeklyNotifications}
                disabled={!nativeRuntime || weeklyNotificationLoading}
                onChange={(event) => void updateWeeklyNotifications(event.target.checked)}
              />
              <span>
                <b>每周本地键报通知</b>
                <small>默认关闭；每周一 09:00 后发送最近 7 天摘要，错过会在当周下次启动补发。</small>
              </span>
            </label>
            <button
              className="inline-test"
              disabled={!nativeRuntime || !weeklyNotifications || weeklyNotificationLoading}
              onClick={() => void sendWeeklyTestNotification()}
            >发送测试通知</button>
          </div>
          <div className="beta-metrics-setting">
            <label className="launch-toggle">
              <input
                type="checkbox"
                checked={betaMetricsEnabled}
                onChange={(event) => updateBetaMetrics(event.target.checked)}
              />
              <span>
                <b>选择加入隐私型 Beta 指标</b>
                <small>默认关闭；只记活跃天数、权限结果与键报范围查看次数，不含按键统计、日期列表或设备 ID。</small>
              </span>
            </label>
            <button
              className="inline-test"
              disabled={!betaMetricsEnabled || !betaMetricsState}
              onClick={() => setShowBetaMetricsPreview(true)}
            >查看将导出的内容</button>
          </div>
        </div>
        <div className="data-actions">
          <button onClick={() => setShowPrivacyGuide(true)}>查看隐私说明</button>
          <button onClick={() => void exportData("json")}>导出 JSON</button>
          <button onClick={() => void exportData("csv")}>导出 CSV</button>
          <button disabled={!nativeRuntime} onClick={() => void exportDiagnostics()} title="仅导出环境、设置状态和固定问题码">导出诊断包</button>
          <button className="danger" onClick={() => setShowClearConfirmation(true)}>清除全部数据</button>
        </div>
        <p className="data-status" aria-live="polite">{dataMessage}</p>
      </section>

      {showPrivacyGuide && (
        <PrivacyGuide
          permission={permission}
          onLater={finishPrivacyGuide}
          onStart={() => void startFromPrivacyGuide()}
        />
      )}

      {showClearConfirmation && (
        <div className="modal-backdrop">
          <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="clear-title" aria-describedby="clear-description">
            <span className="dialog-icon">!</span>
            <h2 id="clear-title">让所有地鼠重新冬眠？</h2>
            <p id="clear-description">这会永久删除本机数据库里的普通键与白名单快捷键小时聚合，并退出及清除可选 Beta 指标，无法撤销。</p>
            <div className="modal-actions">
              <button className="secondary" onClick={() => setShowClearConfirmation(false)}>取消</button>
              <button className="danger" onClick={() => void clearAllData()}>确认清除全部数据</button>
            </div>
          </section>
        </div>
      )}

      {showBetaMetricsPreview && betaMetricsState && (
        <div className="modal-backdrop">
          <section className="beta-metrics-dialog" role="dialog" aria-modal="true" aria-labelledby="beta-metrics-title">
            <p className="eyebrow">OPT-IN BETA METRICS</p>
            <h2 id="beta-metrics-title">这就是将导出的全部内容</h2>
            <p>没有自动上传。退出加入会立即删除本机指标状态。</p>
            <pre>{JSON.stringify(buildBetaMetricsReport(betaMetricsState, permission, new Date()), null, 2)}</pre>
            <div className="modal-actions">
              <button className="secondary" onClick={() => setShowBetaMetricsPreview(false)}>关闭</button>
              <button onClick={() => void exportBetaMetrics()}>主动导出 JSON</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

function PrivacyGuide({
  permission,
  onLater,
  onStart,
}: {
  permission: PermissionStatus;
  onLater: () => void;
  onStart: () => void;
}) {
  return (
    <div className="modal-backdrop">
      <section className="privacy-guide" role="dialog" aria-modal="true" aria-labelledby="privacy-title" aria-describedby="privacy-summary">
        <div className="guide-header">
          <MoleMark active={false} />
          <div><p className="eyebrow">WELCOME TO THE BURROW</p><h2 id="privacy-title">先说清楚，再开始数</h2></div>
        </div>
        <p id="privacy-summary" className="guide-summary">Moleboard 需要输入监控权限来识别物理键，但统计会在读取文字之前完成。</p>
        <div className="guide-steps">
          <article><span>01</span><strong>只数次数</strong><p>例如“本地时间 10 点这一小时，A 键 42 次”。没有逐键时间或顺序。</p></article>
          <article><span>02</span><strong>组合有白名单</strong><p>只把复制、粘贴等十种常用组合记成语义 ID，其他组合立即丢弃。</p></article>
          <article><span>03</span><strong>数据归你</strong><p>SQLite 只在本机。你可以导出 JSON/CSV，也可以随时永久清除。</p></article>
        </div>
        <div className="never-record">
          <strong>我们不记录</strong>
          <span>输入文字、按键顺序、剪贴板、用户名、设备名、窗口标题、应用名、精确事件时间，也不会上传数据。</span>
        </div>
        <div className="modal-actions guide-actions">
          <button className="secondary" onClick={onLater}>稍后再说</button>
          <button onClick={onStart}>{permission === "required" ? "开始统计并授权" : "开始统计"}</button>
        </div>
        <small>选择“稍后再说”仍可进入应用；之后可从“隐私与数据”重新查看或授权。</small>
      </section>
    </div>
  );
}

function MoleMark({ active, large = false }: { active: boolean; large?: boolean }) {
  const idleImage = large ? moleIdleImage : statusIdleImage;
  const hitImage = large ? moleHitImage : statusHitImage;
  return (
    <div className={`mole-mark ${active ? "is-hit" : ""} ${large ? "is-large" : ""}`} aria-label="键盘轻拍地鼠的 Moleboard 标志">
      <img className="mole-idle-frame" src={idleImage} alt="" aria-hidden="true" />
      <img className="mole-hit-frame" src={hitImage} alt="" aria-hidden="true" />
    </div>
  );
}
