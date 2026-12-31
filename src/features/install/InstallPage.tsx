import { useMemo, useState } from 'preact/hooks';
import { Button, Card, Chip, PageHeader } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import {
  isInstallPromptDismissed,
  promptPwaInstall,
  setInstallPromptDismissed,
  usePwaStatus,
  type InstallBrowser,
  type InstallPlatform,
} from '@/infra/pwa';
import { showToast } from '@/state/store';

const PLATFORM_LABELS: Record<InstallPlatform, string> = {
  ios: 'iOS / iPadOS',
  android: 'Android',
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
  other: '其他设备',
};

const BROWSER_LABELS: Record<InstallBrowser, string> = {
  safari: 'Safari',
  chrome: 'Chrome',
  edge: 'Edge',
  firefox: 'Firefox',
  samsung: '三星浏览器',
  other: '其他浏览器',
};

interface InstallGuide {
  title: string;
  steps: string[];
  note?: string;
}

function resolveInstallGuide(platform: InstallPlatform, browser: InstallBrowser): InstallGuide {
  if (platform === 'ios') {
    return {
      title: 'iPhone / iPad',
      steps: [
        '使用 Safari 打开本站（iOS 上第三方浏览器通常无法安装为独立窗口应用）。',
        '点击底部工具栏的分享按钮（方框加向上箭头）。',
        '在菜单中向下滚动，选择「添加到主屏幕」，确认名称为「知行Hub」后点击「添加」。',
        '回到主屏幕，点击新出现的「知行Hub」图标启动；直接从浏览器标签页打开仍会显示浏览器导航栏。',
      ],
      note:
        browser === 'safari'
          ? undefined
          : '当前检测到的浏览器不是 Safari。请改用 Safari 打开本站并添加到主屏幕，才能以独立窗口运行。',
    };
  }
  if (platform === 'android') {
    return {
      title: 'Android 手机或平板',
      steps: [
        '点击浏览器右上角菜单按钮（通常是「⋮」）。',
        '选择「安装应用」或「添加到主屏幕」（不同浏览器文案略有差异）。',
        '确认名称后等待桌面生成「知行Hub」图标。',
        '从主屏幕图标启动，即可隐藏浏览器地址栏与导航栏。',
      ],
      note: browser === 'firefox' ? '部分 Firefox 版本仅创建书签快捷方式；若仍跳出浏览器，建议使用 Chrome 或 Edge 重试。' : undefined,
    };
  }
  if (platform === 'macos') {
    if (browser === 'safari') {
      return {
        title: 'macOS · Safari',
        steps: [
          '在 Safari 中打开本站。',
          '点击菜单栏「文件」→「添加到程序坞…」（macOS Sonoma 14 及以上）。',
          '确认名称后点击「添加」，之后从程序坞或启动台打开知行Hub。',
        ],
        note: '旧版 macOS Safari 可能不支持添加到程序坞，可改用 Chrome 或 Edge 安装为应用。',
      };
    }
    if (browser === 'firefox') {
      return {
        title: 'macOS · Firefox',
        steps: [
          '桌面版 Firefox 暂不支持把网站安装为独立窗口应用。',
          '请改用 Chrome、Edge 或 Safari（文件 → 添加到程序坞）安装。',
          '也可以继续在浏览器中使用本站，或把页面加入书签快速打开。',
        ],
      };
    }
    return {
      title: 'macOS',
      steps: [
        '点击地址栏右侧的安装图标（显示器加向下箭头），或打开浏览器菜单。',
        '选择「投放、保存和分享」→「将页面作为应用安装…」/「安装知行Hub」。',
        '确认后即可从启动台、程序坞或应用列表启动独立窗口版本。',
      ],
    };
  }
  if (platform === 'windows' || platform === 'linux') {
    if (browser === 'firefox') {
      return {
        title: platform === 'windows' ? 'Windows · Firefox' : 'Linux · Firefox',
        steps: [
          '桌面版 Firefox 暂不支持把网站安装为独立窗口应用。',
          '请改用 Chrome 或 Edge 打开本站，然后通过地址栏安装图标或浏览器菜单安装。',
          '也可以继续在浏览器中使用本站，或把页面加入书签快速打开。',
        ],
      };
    }
    return {
      title: platform === 'windows' ? 'Windows' : 'Linux',
      steps: [
        '点击地址栏右侧的安装图标，或打开浏览器菜单。',
        '选择「应用」或「投放、保存和分享」→「将此站点作为应用安装」/「安装知行Hub」。',
        '确认后即可从开始菜单、桌面或应用列表启动独立窗口版本。',
      ],
    };
  }
  return {
    title: '当前设备',
    steps: [
      '打开浏览器菜单，寻找「安装应用」或「添加到主屏幕」选项。',
      '若没有该选项，可更换 Chrome、Edge 或 Safari 后重试。',
      '从新创建的图标启动，即可使用独立窗口。',
    ],
  };
}

const BENEFITS = [
  {
    icon: 'fullscreen' as const,
    title: '隐藏浏览器导航栏',
    description: '从主屏幕或桌面图标启动时以独立窗口显示，不再占用地址栏和前进/后退按钮。',
  },
  {
    icon: 'installApp' as const,
    title: '像应用一样启动',
    description: '可直接固定到主屏幕、开始菜单、程序坞或应用列表，一键进入学习概览。',
  },
  {
    icon: 'save' as const,
    title: '学习记录继续共享',
    description: '与浏览器版本使用同一份本地数据，收藏、错题、统计和同步配置都不受影响。',
  },
  {
    icon: 'database' as const,
    title: '可配合离线题库',
    description: '在「离线题库」下载章节离线包后，断网时也能继续学习已下载内容。',
  },
];

export default function InstallPage() {
  const pwa = usePwaStatus();
  const [installing, setInstalling] = useState(false);
  const [installMessage, setInstallMessage] = useState('');
  const [promptDismissed, setPromptDismissed] = useState(() => isInstallPromptDismissed());
  const guide = useMemo(() => resolveInstallGuide(pwa.platform, pwa.browser), [pwa.platform, pwa.browser]);

  const handleInstall = async () => {
    if (installing) return;
    setInstalling(true);
    setInstallMessage('');
    const { outcome } = await promptPwaInstall();
    setInstalling(false);
    if (outcome === 'accepted') {
      setInstallMessage('已开始安装。请从主屏幕或桌面图标启动知行Hub，以独立窗口运行并隐藏浏览器导航栏。');
      showToast('已开始安装知行Hub');
    } else if (outcome === 'dismissed') {
      setInstallMessage('已取消安装。你可以按下方步骤手动安装，或稍后再次点击安装按钮。');
      showToast('已取消安装');
    } else {
      setInstallMessage('当前浏览器未提供一键安装，请按下方步骤手动安装。');
    }
  };

  const restorePrompt = () => {
    setInstallPromptDismissed(false);
    setPromptDismissed(false);
    showToast('已恢复首页安装提示');
  };

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="安装为 App"
        subtitle="从主屏幕或桌面图标启动，获得无浏览器导航栏的独立窗口体验"
        info={{
          title: '安装为 App 说明',
          content: (
            <div class="space-y-3 text-[13.5px] leading-relaxed text-on-surface-variant">
              <p>
                本站支持通过浏览器安装为渐进式 Web 应用（PWA），安装后与网页版共享同一份本地学习记录，无需应用商店。
              </p>
              <p>
                只有从主屏幕或桌面上的知行Hub图标启动时才会隐藏浏览器导航栏；直接打开网页链接仍在浏览器中运行。
              </p>
            </div>
          ),
        }}
      />

      {/* Current runtime status */}
      <Card
        tone={pwa.standalone ? 'low' : 'default'}
        class={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${
          pwa.standalone ? 'border-success/40 bg-success-container/30' : ''
        }`}
      >
        <div class="flex min-w-0 items-start gap-3">
          <span
            class={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              pwa.standalone
                ? 'bg-success-container text-on-success-container'
                : 'bg-primary-container text-on-primary-container'
            }`}
          >
            <Icon name={pwa.standalone ? 'checkCircle' : 'installApp'} size={22} />
          </span>
          <div class="min-w-0 space-y-1">
            <div class="text-[15px] font-semibold text-on-surface">
              {pwa.standalone
                ? '已作为独立 App 运行'
                : pwa.installed
                  ? '已安装，请从 App 图标启动'
                  : '当前在浏览器标签页中运行'}
            </div>
            <p class="text-[13px] leading-relaxed text-on-surface-variant">
              {pwa.standalone
                ? '当前窗口已隐藏浏览器地址栏与导航栏，站内页面切换会保持在独立窗口内完成。'
                : pwa.installed
                  ? '当前标签页仍会显示浏览器导航栏；请回到主屏幕或桌面，点击知行Hub图标启动独立窗口版本。'
                  : '直接打开网页时仍会显示浏览器地址栏与导航按钮；安装后从图标启动即可隐藏浏览器导航栏。'}
            </p>
          </div>
        </div>
        <div class="flex shrink-0 flex-wrap items-center gap-1.5 pl-[52px] sm:pl-0 sm:justify-end">
          <Chip tone={pwa.standalone ? 'success' : 'neutral'}>
            {pwa.standalone ? '独立窗口模式' : '浏览器模式'}
          </Chip>
          <Chip>{PLATFORM_LABELS[pwa.platform]}</Chip>
          <Chip>{BROWSER_LABELS[pwa.browser]}</Chip>
        </div>
      </Card>

      {/* One-tap install / manual guide */}
      <Card class="space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 space-y-1">
            <h2 class="text-[16px] font-semibold text-on-surface">
              {pwa.standalone ? '安装完成' : '安装知行Hub'}
            </h2>
            <p class="text-[13px] leading-relaxed text-on-surface-variant">
              {pwa.standalone
                ? '你正在使用已安装的独立窗口版本。'
                : pwa.canPrompt
                  ? '浏览器已提供一键安装，点击下方按钮后在弹窗中确认即可。'
                  : '当前浏览器未提供一键安装按钮，请按对应设备的步骤手动安装。'}
            </p>
          </div>
          {!pwa.standalone && pwa.canPrompt && (
            <Button
              variant="filled"
              icon="installApp"
              disabled={installing}
              onClick={() => void handleInstall()}
            >
              {installing ? '正在唤起安装…' : '安装知行Hub'}
            </Button>
          )}
        </div>

        {installMessage && (
          <div
            role="status"
            class="rounded-xl bg-secondary-container px-3.5 py-2.5 text-[13px] text-on-secondary-container"
          >
            {installMessage}
          </div>
        )}

        {!pwa.standalone && (
          <div class="space-y-3 rounded-xl border border-outline-variant/60 bg-surface-low p-3.5 sm:p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-[14px] font-semibold text-on-surface">
                手动安装步骤 · {guide.title}
              </h3>
              <Chip tone="primary">{BROWSER_LABELS[pwa.browser]}</Chip>
            </div>
            <ol class="space-y-2.5">
              {guide.steps.map((step, index) => (
                <li key={index} class="flex items-start gap-2.5 text-[13px] leading-relaxed text-on-surface">
                  <span
                    aria-hidden="true"
                    class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-container text-[11px] font-semibold text-on-primary-container"
                  >
                    {index + 1}
                  </span>
                  <span class="min-w-0 flex-1">{step}</span>
                </li>
              ))}
            </ol>
            {guide.note && (
              <p class="rounded-lg bg-warning-container px-3 py-2 text-[12.5px] leading-relaxed text-on-warning-container">
                {guide.note}
              </p>
            )}
          </div>
        )}
      </Card>

      {/* Why browser navigation may still appear */}
      <Card class="space-y-3">
        <div class="flex items-center gap-2">
          <Icon name="info" size={18} class="text-primary" />
          <h2 class="text-[16px] font-semibold text-on-surface">为什么安装后仍可能看到浏览器导航栏？</h2>
        </div>
        <ul class="space-y-2.5 text-[13px] leading-relaxed text-on-surface-variant">
          <li class="flex items-start gap-2">
            <span aria-hidden="true" class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span>
              <strong class="font-medium text-on-surface">仍从浏览器标签页打开：</strong>
              直接点击网页链接会在浏览器里显示地址栏；请从主屏幕或桌面上的知行Hub图标启动。
            </span>
          </li>
          <li class="flex items-start gap-2">
            <span aria-hidden="true" class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span>
              <strong class="font-medium text-on-surface">iOS 安装方式不同：</strong>
              需通过 Safari 的「分享 → 添加到主屏幕」创建图标；第三方浏览器或旧版系统可能只生成普通书签快捷方式。
            </span>
          </li>
          <li class="flex items-start gap-2">
            <span aria-hidden="true" class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span>
              <strong class="font-medium text-on-surface">旧图标缺少独立窗口配置：</strong>
              站点现已提供 standalone 应用清单；如果之前创建过快捷方式，请删除旧图标后重新安装。
            </span>
          </li>
          <li class="flex items-start gap-2">
            <span aria-hidden="true" class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span>
              <strong class="font-medium text-on-surface">外部链接会在浏览器打开：</strong>
              GitHub、友链等站外链接会交给系统浏览器；站内页面切换使用 Hash 路由，会继续留在 App 窗口内。
            </span>
          </li>
        </ul>
      </Card>

      {/* Benefits */}
      <Card class="space-y-4">
        <h2 class="text-[16px] font-semibold text-on-surface">安装后的变化</h2>
        <ul class="grid gap-3 sm:grid-cols-2">
          {BENEFITS.map(item => (
            <li key={item.title} class="flex items-start gap-3 rounded-xl border border-outline-variant/60 bg-surface-low p-3.5">
              <span class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-container text-on-primary-container">
                <Icon name={item.icon} size={18} />
              </span>
              <div class="min-w-0 space-y-0.5">
                <div class="text-[13.5px] font-medium text-on-surface">{item.title}</div>
                <p class="text-[12.5px] leading-relaxed text-on-surface-variant">{item.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {/* Home prompt preference */}
      <Card tone="low" padding="sm" class="flex flex-wrap items-center justify-between gap-3 !p-3.5">
        <div class="min-w-0 space-y-0.5">
          <div class="text-[13.5px] font-medium text-on-surface">学习概览的安装提示</div>
          <p class="text-[12.5px] text-on-surface-variant">
            {promptDismissed
              ? '你已选择不再显示首次启动的安装提示。'
              : '仅在浏览器提供原生安装能力时，学习概览才会显示可关闭的安装提示；不支持的平台不会主动提示。'}
          </p>
        </div>
        {promptDismissed && (
          <Button variant="outlined" size="sm" icon="refresh" onClick={restorePrompt}>
            恢复安装提示
          </Button>
        )}
      </Card>
    </div>
  );
}
