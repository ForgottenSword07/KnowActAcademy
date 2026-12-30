import { Card, PageHeader } from '@/design-system/components';

interface FriendLink {
  name: string;
  description: string;
  url: string;
  hostLabel: string;
}

const FRIEND_LINKS: ReadonlyArray<FriendLink> = [
  {
    name: '知行学习（原项目线上版）',
    description: 'PilotMiku 维护的原版 KnowActAcademy 在线学习站点',
    url: 'https://pilotmiku.github.io/KnowActAcademy/#/',
    hostLabel: 'pilotmiku.github.io',
  },
  {
    name: 're-words · 词页',
    description: 'a1q177 维护的在线词汇书学习工具',
    url: 'https://a1q177.github.io/re-words/',
    hostLabel: 'a1q177.github.io',
  },
];

export default function AboutPage() {
  return (
    <div class="space-y-6 md-enter">
      <PageHeader title="关于" subtitle="知行学习（衍生维护版）· 项目信息、版权声明与开源致谢" />

      <Card class="space-y-5" aria-labelledby="about-project-title">
        <section
          aria-labelledby="about-project-title"
          class="space-y-3 rounded-2xl border border-primary/25 bg-primary-container/25 p-4"
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <h2 id="about-project-title" class="text-[15px] font-semibold text-on-surface">
                  KnowActAcademy（ForgottenSword07 衍生版）
                </h2>
                <span class="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                  独立维护 · Fork
                </span>
              </div>
              <p class="text-[13px] text-on-surface-variant">
                本站点由 ForgottenSword07 基于 PilotMiku/KnowActAcademy 二次开发并独立维护，并非原作者官方站点。
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-[13px] font-medium">
            <a
              href="https://github.com/ForgottenSword07/KnowActAcademy"
              target="_blank"
              rel="noreferrer"
              class="text-primary hover:underline"
            >
              线上仓库 (GitHub) ↗
            </a>
            <a
              href="https://github.com/ForgottenSword07/KnowActAcademy/issues"
              target="_blank"
              rel="noreferrer"
              class="text-primary hover:underline"
            >
              问题反馈 (Issues) ↗
            </a>
            <a
              href="https://github.com/ForgottenSword07/KnowActAcademy/blob/main/LICENSE"
              target="_blank"
              rel="noreferrer"
              class="text-primary hover:underline"
            >
              开源许可 (MIT License) ↗
            </a>
          </div>

          <p class="text-[12px] text-on-surface-variant">
            如遇到题目勘误、功能异常或有改进建议，请优先通过当前仓库的 Issues 提交反馈。
          </p>
        </section>

        <section
          aria-labelledby="about-copyright-title"
          class="space-y-3 rounded-2xl border border-outline-variant/60 bg-surface-low p-4"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="about-copyright-title" class="text-[14px] font-semibold text-on-surface">
              版权信息
            </h2>
            <a
              href="https://github.com/ForgottenSword07/KnowActAcademy/blob/main/LICENSE"
              target="_blank"
              rel="noreferrer"
              class="text-[13px] font-medium text-primary hover:underline"
            >
              查看 LICENSE ↗
            </a>
          </div>

          <div class="space-y-2 text-[13px]">
            <div>
              <div class="font-medium text-on-surface">
                Copyright (c) 2026 ForgottenSword07 (Modifications and derivative works)
              </div>
              <div class="text-[12px] text-on-surface-variant">
                当前衍生版本的二次开发、界面重构与新增扩展内容版权
              </div>
            </div>
            <div>
              <div class="font-medium text-on-surface">
                Copyright (c) 2026 PilotMiku (Original work: PilotMiku/KnowActAcademy)
              </div>
              <div class="text-[12px] text-on-surface-variant">
                原项目 KnowActAcademy 作者与原始代码版权所有者
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="about-friends-title" class="space-y-3">
          <div>
            <h2 id="about-friends-title" class="text-[14px] font-semibold text-on-surface">
              友链
            </h2>
            <p class="text-[12px] text-on-surface-variant">相关站点与学习资源推荐</p>
          </div>

          <ul class="grid gap-3 sm:grid-cols-2">
            {FRIEND_LINKS.map(item => (
              <li key={item.url}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  class="group flex h-full flex-col justify-between gap-2 rounded-2xl border border-outline-variant/60 bg-surface-low p-4 transition-colors hover:border-primary/40 hover:bg-surface"
                >
                  <div class="space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-medium text-on-surface group-hover:text-primary">
                        {item.name}
                      </span>
                      <span class="shrink-0 text-[13px] font-medium text-primary">访问 ↗</span>
                    </div>
                    <p class="text-[12px] text-on-surface-variant">{item.description}</p>
                  </div>
                  <span class="text-[11px] text-on-surface-variant/80">{item.hostLabel}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="about-credits-title" class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="about-credits-title" class="text-[14px] font-semibold text-on-surface">
                致谢与来源
              </h2>
              <p class="text-[12px] text-on-surface-variant">感谢以下开源项目、设计参考与题库贡献者</p>
            </div>
            <a
              href="./THIRD-PARTY-LICENSES.txt"
              target="_blank"
              rel="noreferrer"
              class="text-[13px] font-medium text-primary hover:underline"
            >
              查看第三方许可全文 ↗
            </a>
          </div>

          <ul class="divide-y divide-outline-variant/50 text-[14px]">
            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">KnowActAcademy</div>
                <div class="text-[12px] text-on-surface-variant">
                  原作者 PilotMiku · 核心架构、题库整理管线与学习体验（MIT 许可）
                </div>
              </div>
              <a
                href="https://github.com/PilotMiku/KnowActAcademy"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">USTC-Question-Bank</div>
                <div class="text-[12px] text-on-surface-variant">DDNdles · 部分题库来源</div>
              </div>
              <a
                href="https://github.com/DDNdles/USTC-Question-Bank"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">NEUMathe la-dsl</div>
                <div class="text-[12px] text-on-surface-variant">
                  线性代数随机出题引擎（WebAssembly · MIT 许可）
                </div>
              </div>
              <a
                href="https://github.com/neumathe/la-dsl"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">perfect-freehand</div>
                <div class="text-[12px] text-on-surface-variant">
                  Steve Ruiz（Copyright (c) 2021 Stephen Ruiz Ltd）· 压感手写笔迹引擎（MIT 许可）
                </div>
              </div>
              <a
                href="https://github.com/steveruizok/perfect-freehand"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">Preact</div>
                <div class="text-[12px] text-on-surface-variant">
                  Jason Miller &amp; Preact Contributors · 轻量级前端组件框架（MIT 许可）
                </div>
              </div>
              <a
                href="https://github.com/preactjs/preact"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">Material Color Utilities &amp; Material Symbols</div>
                <div class="text-[12px] text-on-surface-variant">
                  Google LLC · Material Design 3 动态配色算法与内置矢量图标路径（Apache-2.0 许可）
                </div>
              </div>
              <a
                href="https://github.com/material-foundation/material-color-utilities"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">Tailwind CSS</div>
                <div class="text-[12px] text-on-surface-variant">
                  Tailwind Labs, Inc. · 实用优先 CSS 样式引擎（MIT 许可）
                </div>
              </div>
              <a
                href="https://github.com/tailwindlabs/tailwindcss"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">KaTeX</div>
                <div class="text-[12px] text-on-surface-variant">
                  Khan Academy &amp; Contributors · 浏览器端数学公式排版渲染（MIT 许可）
                </div>
              </div>
              <a
                href="https://github.com/KaTeX/KaTeX"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">Go (WebAssembly Runtime)</div>
                <div class="text-[12px] text-on-surface-variant">
                  The Go Authors · 线代随机出题引擎 WASM 运行时（BSD-3-Clause 许可）
                </div>
              </div>
              <a
                href="https://go.dev/"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                go.dev ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">Chatbox</div>
                <div class="text-[12px] text-on-surface-variant">
                  Chatbox AI / Bin-Huang · AI 供应商配置与交互设计参考（独立实现；原项目采用 GPL-3.0 许可）
                </div>
              </div>
              <a
                href="https://github.com/chatboxai/chatbox"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">neumath / neu 小站版</div>
                <div class="text-[12px] text-on-surface-variant">数学题库主要来源与原项目启发</div>
              </div>
              <span class="text-[12px] text-on-surface-variant">MIT License</span>
            </li>
          </ul>
        </section>
      </Card>
    </div>
  );
}
