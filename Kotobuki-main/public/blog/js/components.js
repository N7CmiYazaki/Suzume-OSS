/* =============================================================
   components.js — 共通コンポーネント層（唯一の実装元）
   規則（設計仕様書 §3.2 / AGENTS.md §11.2）:
   - 同じ用途のUIは必ずここで作る。ページ内の複製テンプレートを作らない。
   - 表示差分は variant / props で管理する。
   - 装飾はトークン（styles.css の :root）だけを参照する。
   - ページ側のHTMLは <div data-render="名前"> のプレースホルダーだけを持つ。
   ============================================================= */

window.UI = (function () {
  "use strict";

  /* ---------- DOM ユーティリティ ---------- */

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const key of Object.keys(attrs)) {
        const value = attrs[key];
        if (value === null || value === undefined || value === false) continue;
        if (key === "class") node.className = value;
        else if (key === "text") node.textContent = value;
        else if (key === "html") node.innerHTML = value;
        else if (key.startsWith("data-") || key === "role" || key.startsWith("aria-")) node.setAttribute(key, value);
        else node[key] = value;
      }
    }
    for (const child of [].concat(children === undefined ? [] : children)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }

  /* srcset を生成する。画像 URL の w パラメータだけを差し替える。 */
  function srcset(url, widths) {
    return (widths || [480, 800, 1200, 1600])
      .map((w) => {
        const u = new URL(url);
        u.searchParams.set("w", String(w));
        return `${u.href} ${w}w`;
      })
      .join(", ");
  }

  /* ビューポート応答の sizes。カード・本文・Hero で語彙を固定する。 */
  const sizes = {
    card: "(max-width: 639px) calc(100vw - 32px), (max-width: 1023px) calc((100vw - 88px) / 2), (max-width: 1295px) calc((100vw - 144px) / 3), 384px",
    feature: "(max-width: 639px) calc(100vw - 72px), (max-width: 767px) calc(100vw - 160px), (max-width: 1023px) calc((100vw - 208px) / 2), (max-width: 1295px) calc((100vw - 240px) / 2), 528px",
    hero: "(max-width: 767px) calc(100vw - 32px), (max-width: 899px) calc(100vw - 64px), (max-width: 1023px) calc((100vw - 88px) * .6), (max-width: 1295px) calc((100vw - 144px) * .55), 640px",
    articleHero: "(max-width: 767px) calc(100vw - 36px), 680px",
    figure: "(max-width: 767px) calc(100vw - 36px), (max-width: 807px) calc(100vw - 48px), 760px",
    avatar: "32px"
  };

  function picture(url, alt, opts) {
    const o = opts || {};
    return el("img", {
      src: url,
      srcset: srcset(url, o.widths),
      sizes: o.sizes || sizes.card,
      alt: alt,
      loading: o.eager ? "eager" : "lazy",
      decoding: "async",
      fetchpriority: o.eager ? "high" : undefined,
      class: o.class
    });
  }

  /* 行内マークアップ: **強調** と `code` のみを support。innerHTML は使わない。 */
  const ICONS = {
    search: el("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", html: '<circle cx="10.8" cy="10.8" r="6.3"></circle><path d="m15.4 15.4 4.1 4.1"></path>' })
  };

  function inline(text, target) {
    const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    let last = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > last) target.append(text.slice(last, match.index));
      const token = match[0];
      if (token.startsWith("**")) target.append(el("strong", { text: token.slice(2, -2) }));
      else target.append(el("code", { text: token.slice(1, -1) }));
      last = match.index + token.length;
    }
    if (last < text.length) target.append(text.slice(last));
    return target;
  }

  function dateAttr(date) {
    return date.replaceAll(".", "-");
  }

  function readingMinutes(article) {
    return Math.max(1, Math.round(window.SiteData.bodyText(article).length / 350));
  }

  /* ---------- 記事メタ ---------- */

  function ArticleMetadata(article, variant) {
    const meta = el(variant === "byline" ? "div" : "span", { class: variant === "byline" ? "article-byline" : "card-meta" });
    const parts = [
      el("time", { datetime: dateAttr(article.date), text: article.date }),
      article.author,
      `${readingMinutes(article)}分`
    ];
    parts.forEach((part, index) => {
      if (index > 0) meta.append(el("span", { "aria-hidden": "true", text: "・" }));
      meta.append(typeof part === "string" ? document.createTextNode(part) : part);
    });
    return meta;
  }

  function AuthorAvatar(name) {
    const profile = window.SiteData.authorProfiles[name];
    return picture(profile.image, profile.imageAlt, {
      sizes: sizes.avatar,
      widths: [200, 400, 800],
      class: "author-avatar"
    });
  }

  /* ---------- カード ---------- */

  function articleHref(article) {
    return `article.html?slug=${encodeURIComponent(article.id)}`;
  }

  function ArticleCard(article, variant) {
    const card = el("article", { class: `article-card${variant ? ` is-${variant}` : ""}` });
    const link = el("a", { class: "article-open", href: articleHref(article) });

    if (variant === "list") {
      link.append(el("time", {
        class: "list-date",
        datetime: dateAttr(article.date),
        text: article.date
      }));
      link.append(el("h3", { class: "card-title", text: article.title }));
      link.append(el("p", { class: "card-excerpt", text: article.excerpt }));
      link.append(el("span", { class: "list-author", text: article.author }));
      card.append(link);
      return card;
    }

    if (variant !== "text-only") {
      link.append(
        el("span", { class: "article-image" }, picture(article.image, article.imageAlt, {
          sizes: variant === "compact" ? "120px" : sizes.card,
          widths: variant === "compact" ? [240, 480] : [480, 800, 1200, 1600]
        }))
      );
    }
    link.append(el("span", { class: "card-category", text: window.SiteData.categories[article.category] }));
    link.append(el("h3", { class: "card-title", text: article.title }));
    if (variant !== "compact" && variant !== "text-only") link.append(el("p", { class: "card-excerpt", text: article.excerpt }));
    link.append(ArticleMetadata(article));
    card.append(link);
    return card;
  }

  function ArticleGrid(articles, opts) {
    const o = opts || {};
    return el(o.as || "div", { class: `article-grid${o.variant ? ` is-${o.variant}` : ""}${o.class ? ` ${o.class}` : ""}`, id: o.id },
      articles.map((article) => ArticleCard(article, o.variant)));
  }

  /* TopicChip — href を渡せば導線（a）、無ければ絞り込み（button）になる。
     同じ見た目の部品を二実装しないための分岐はここ-only。 */
  function TopicChip(topic, options) {
    const o = options || {};
    const isActive = Boolean(o.active);
    const attrs = { class: `topic-chip${isActive ? " is-active" : ""}`, "data-category": topic.id };
    const children = [
      el("span", { class: "topic-chip-copy" }, [
        el("span", { class: "topic-label", text: topic.label }),
        topic.description ? el("span", { class: "topic-description", text: topic.description }) : null
      ]),
      topic.count === undefined ? null : el("span", { class: "topic-count" }, [
        String(topic.count),
        el("span", { class: "visually-hidden", text: "件の記事" })
      ])
    ];
    if (o.href) {
      attrs.href = o.href;
      attrs["aria-current"] = isActive ? "page" : null;
      return el("a", attrs, children);
    }
    attrs.type = "button";
    attrs["aria-pressed"] = String(isActive);
    return el("button", attrs, children);
  }

  function SectionHeading(config) {
    const wrap = el("div", { class: "section-heading" });
    const text = el("div", { class: "section-heading-text" });
    if (config.eyebrow) text.append(el("p", { class: "eyebrow", text: config.eyebrow }));
    text.append(el("h2", { id: config.id, text: config.title }));
    if (config.description) text.append(el("p", { class: "section-description", text: config.description }));
    wrap.append(text);
    if (config.action) wrap.append(el("a", { class: "text-link section-action", href: config.action.href, text: config.action.label }));
    return wrap;
  }

  /* ---------- ページ共通の枠 ---------- */

  function resolveHref(item, isHome) {
    if (item.page) return isHome ? item.page : item.page;
    return isHome ? item.hash : `index.html${item.hash}`;
  }

  function SiteHeader(ctx) {
    const site = window.SiteData.site;
    const isHome = ctx.page === "home";
    const header = el("header", { class: "site-header" });
    const inner = el("div", { class: "header-inner" });

    inner.append(el("a", {
      class: "wordmark",
      href: isHome ? "#top" : "index.html#top",
      "aria-label": `${site.name} ホーム`
    }, el("span", { class: "wordmark-text", text: site.name })));

    inner.append(el("nav", { class: "global-nav", id: "global-nav", "aria-label": "グローバルナビゲーション" },
      site.nav.map((item) => el("a", { href: resolveHref(item, isHome), text: item.label }))));

    inner.append(el("button", {
      class: "header-menu-toggle",
      type: "button",
      "aria-label": "メニュー",
      "aria-expanded": "false",
      "aria-controls": "global-nav"
    }, el("span", { class: "menu-toggle-icon", "aria-hidden": "true" }, [el("i"), el("i")])));

    inner.append(el("button", {
      class: "search-toggle",
      type: "button",
      "aria-label": "記事を検索",
      "aria-expanded": "false",
      "aria-controls": "search-panel"
    }, ICONS.search.cloneNode(true)));

    inner.append(el("a", { class: "header-contact", href: resolveHref(site.contact, isHome), text: site.contact.label }));
    header.append(inner);

    header.append(el("div", { class: "search-panel", id: "search-panel", hidden: true }, [
      el("label", { for: "article-search", text: "記事を検索" }),
      el("form", { class: "search-field", action: "index.html", method: "get" }, [
        ICONS.search.cloneNode(true),
        el("input", { id: "article-search", name: "q", type: "search", placeholder: "キーワードを入力" }),
        el("button", { class: "search-clear", type: "button", "aria-label": "検索をクリア", text: "クリア" })
      ])
    ]));
    return header;
  }

  function SiteFooter(ctx) {
    const site = window.SiteData.site;
    const isHome = ctx.page === "home";
    const link = (item) => el("a", { href: resolveHref(item, isHome), text: item.label });

    const footer = el("footer", { class: "site-footer", id: isHome ? "about" : null });
    const inner = el("div", { class: "footer-inner page-wrap" });

    inner.append(el("div", { class: "footer-brand" }, [
      el("a", { class: "wordmark footer-wordmark", href: isHome ? "#top" : "index.html#top" },
        el("span", { class: "wordmark-text", text: site.name })),
      el("p", { text: site.tagline })
    ]));

    inner.append(el("nav", { class: "footer-nav", "aria-label": "フッターナビゲーション" }, [
      el("h3", { class: "footer-nav-heading", text: "ナビゲーション" }),
      el("a", { href: resolveHref({ hash: "#latest" }, isHome), text: "最新の記事" }),
      el("a", { href: "category.html", text: "カテゴリー" }),
      el("a", { href: "members.html", text: "メンバー" })
    ]));

    inner.append(el("nav", { class: "footer-nav footer-topics", "aria-label": "トピック" }, [
      el("h3", { class: "footer-nav-heading", text: "トピック" }),
      ...window.SiteData.categoryList().map((category) =>
        el("a", { href: `category.html?category=${encodeURIComponent(category.id)}`, text: category.label }))
    ]));

    inner.append(el("nav", { class: "footer-nav footer-social", "aria-label": "ソーシャル共有" }, [
      el("h3", { class: "footer-nav-heading", text: "共有" }),
      el("a", { "data-share": "x", href: "https://twitter.com/intent/tweet", target: "_blank", rel: "noopener noreferrer", text: "Xで共有" }),
      el("a", { "data-share": "linkedin", href: "https://www.linkedin.com/sharing/share-offsite/", target: "_blank", rel: "noopener noreferrer", text: "LinkedInで共有" })
    ]));

    /* 法的情報は必ずリンクにする（実体ページ: privacy.html / terms.html）。span にしない。 */
    inner.append(el("div", { class: "footer-meta" }, [
      el("nav", { class: "footer-legal", "aria-label": "法令情報" },
        site.legal.map((item) => el("a", { href: item.href, text: item.label }))),
      el("p", { text: site.copyright }),
      el("a", { class: "footer-top", href: isHome ? "#top" : "#main", text: "ページの先頭へ戻る" })
    ]));

    footer.append(inner);
    return footer;
  }

  /* ---------- トップページのセクション ---------- */

  function HeroSection() {
    const article = window.SiteData.featured();
    const section = el("section", { class: "hero page-wrap", id: "top", "aria-labelledby": "hero-title" });
    section.append(el("a", { class: "hero-story", href: articleHref(article) }, [
      el("div", { class: "hero-copy" }, [
        el("p", { class: "eyebrow", text: window.SiteData.categories[article.category] }),
        el("h1", { id: "hero-title", text: article.title }),
        el("p", { class: "hero-description", text: article.excerpt }),
        el("p", { class: "hero-meta" }, [
          el("time", { datetime: dateAttr(article.date), text: article.date }),
          " ・ ",
          `${readingMinutes(article)}分で読めます`
        ]),
        el("span", { class: "text-link hero-link", text: "記事を読む" })
      ]),
      el("div", { class: "hero-visual" },
        picture(article.image, article.imageAlt, { sizes: sizes.hero, eager: true, widths: [720, 1200, 1600] }))
    ]));
    return section;
  }

  function FeaturedStory(articles, heading) {
    const section = el("section", { class: "featured-section", id: "featured", "aria-labelledby": "featured-heading" });
    const inner = el("div", { class: "featured-inner page-wrap" });
    inner.append(el("div", { class: "featured-heading" }, el("h2", { id: "featured-heading", text: heading })));
    inner.append(ArticleGrid(articles, { variant: "media-large", class: "featured-grid" }));
    section.append(inner);
    return section;
  }

  function ArticleShare() {
    return el("nav", { class: "article-share", "aria-label": "この記事を共有" }, [
      el("a", {
        class: "article-share-button",
        "data-share": "x",
        href: "https://twitter.com/intent/tweet",
        target: "_blank",
        rel: "noopener noreferrer",
        text: "Xで共有"
      }),
      el("a", {
        class: "article-share-button",
        "data-share": "linkedin",
        href: "https://www.linkedin.com/sharing/share-offsite/",
        target: "_blank",
        rel: "noopener noreferrer",
        text: "LinkedInで共有"
      }),
      el("button", {
        class: "article-share-button",
        type: "button",
        "data-copy-link": true,
        text: "リンクをコピー"
      }),
      el("span", { class: "article-share-status", "data-copy-link-status": true, "aria-live": "polite" })
    ]);
  }

  /* ---------- 記事本文（ブロック → DOM） ---------- */

  function ArticleBody(article) {
    const body = el("div", { class: "article-container prose" });
    const tocItems = [];
    for (const block of article.content) {
      if (block.type === "h2" || block.type === "h3" || block.type === "h4") {
        const heading = el(block.type, { text: block.text });
        if (block.type === "h2" || block.type === "h3") {
          heading.id = `article-section-${tocItems.length + 1}`;
          tocItems.push({ id: heading.id, level: block.type, text: block.text });
        }
        body.append(heading);
        continue;
      }
      if (block.type === "p") {
        body.append(inline(block.text, el("p")));
        continue;
      }
      if (block.type === "list") {
        body.append(el(block.order ? "ol" : "ul", {},
          block.items.map((item) => inline(item, el("li")))));
        continue;
      }
      if (block.type === "quote") {
        body.append(el("blockquote", {}, [
          el("p", { text: block.text }),
          block.cite ? el("cite", { text: `— ${block.cite}` }) : null
        ]));
        continue;
      }
      if (block.type === "code") {
        const language = block.lang || "text";
        body.append(el("div", { class: "code-block" }, [
          el("div", { class: "code-block-header" }, [
            el("span", { class: "code-language", text: language }),
            el("button", { class: "code-copy", type: "button", "data-copy-code": true, text: "コードをコピー" }),
            el("span", { class: "visually-hidden", "aria-live": "polite", "data-copy-status": true })
          ]),
          el("pre", {}, el("code", { class: `language-${language}`, text: block.code }))
        ]));
        continue;
      }
      if (block.type === "figure") {
        body.append(el("figure", {}, [
          picture(block.image, block.alt, { sizes: sizes.figure, widths: [640, 960, 1200] }),
          block.caption ? el("figcaption", { text: block.caption }) : null
        ]));
      }
    }
    const hasToc = tocItems.length >= 4;
    const toc = hasToc ? el("details", {
      class: "article-toc",
      open: window.matchMedia("(min-width: 1024px)").matches
    }, [
      el("summary", { text: "この記事の内容" }),
      el("ol", {}, tocItems.map((item) =>
        el("li", { class: item.level === "h3" ? "is-subheading" : null },
          el("a", { href: `#${item.id}`, text: item.text }))))
    ]) : null;
    return {
      toc: toc,
      body: el("div", {
        class: "article-body",
        id: "article-body"
      }, body)
    };
  }

  /* SiteData への薄いアダプタ。ページ側は SiteData の形を直接知らないようにする。 */
  function sites() {
    const data = window.SiteData;
    return {
      name: data.site.name,
      site: data.site,
      list: data.all(),
      featuredArticle: data.featured(),
      featuredArticles: data.featuredStories(),
      categories: data.categories,
      categoryList: data.categoryList(),
      authorProfiles: data.authorProfiles,
      byId: data.byId,
      relatedOf: data.relatedOf,
      bodyText: data.bodyText
    };
  }

  function categoryLabel(id) {
    return window.SiteData.categories[id] || id;
  }

  /* プレースホルダー <div data-render="..."> を実体で置き換える。 */
  function render(name, factory) {
    const placeholder = document.querySelector(`[data-render="${name}"]`);
    if (!placeholder) return null;
    const node = factory();
    if (node) placeholder.replaceWith(node);
    return node;
  }

  return {
    sites: sites,
    categoryLabel: categoryLabel,
    el: el,
    inline: inline,
    picture: picture,
    srcset: srcset,
    sizes: sizes,
    dateAttr: dateAttr,
    readingMinutes: readingMinutes,
    articleHref: articleHref,
    ArticleMetadata: ArticleMetadata,
    AuthorAvatar: AuthorAvatar,
    ArticleCard: ArticleCard,
    ArticleGrid: ArticleGrid,
    TopicChip: TopicChip,
    SectionHeading: SectionHeading,
    SiteHeader: SiteHeader,
    SiteFooter: SiteFooter,
    HeroSection: HeroSection,
    FeaturedStory: FeaturedStory,
    ArticleShare: ArticleShare,
    ArticleBody: ArticleBody,
    render: render
  };
})();
