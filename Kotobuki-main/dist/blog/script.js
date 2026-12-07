/* =============================================================
   script.js — ページコントローラ
   レンダリングはすべて components.js（UI）と site-data.js（SiteData）経由。
   ページ固有のテンプレート文字列を作らないこと。
   ============================================================= */

(function () {
  "use strict";

  const page = document.body.dataset.page || "home";
  const params = new URLSearchParams(window.location.search);
  const ctx = { page: page, current: params.get("category") || "all" };

  /* ---------- 1. 全ページ共通の枠 ---------- */
  UI.render("site-header", () => UI.SiteHeader(ctx));
  UI.render("site-footer", () => UI.SiteFooter(ctx));

  /* ---------- 2. ページ固有のセクション ---------- */

  /* カテゴリー一覧への導線 */
  function categoryLinks() {
    const articles = UI.sites().list;
    return [{
      id: "all",
      label: "すべて",
      description: "公開中の記事をまとめて表示します。",
      count: articles.length
    }].concat(
      UI.sites().categoryList.map((category) => ({
        id: category.id,
        label: category.label,
        description: category.description,
        count: articles.filter((article) => article.category === category.id).length
      }))
    ).map((topic) => UI.TopicChip(topic, {
      active: topic.id === ctx.current,
      href: `category.html?category=${encodeURIComponent(topic.id)}`
    }));
  }

  function renderCategoryLinks() {
    return UI.el("nav", { class: "category-links", "aria-label": "記事カテゴリー" }, categoryLinks());
  }

  if (page === "home") {
    UI.render("hero", () => UI.HeroSection());
    UI.render("featured", () => UI.FeaturedStory(UI.sites().featuredArticles, "今週の特集"));
    UI.render("latest-heading", () => UI.SectionHeading({
      id: "latest-title",
      title: "新着の記事",
      description: "最近公開した記事を一覧から探せます。",
      action: { label: "すべての記事", href: "category.html" }
    }));
  }
  if (page === "category") {
    UI.render("category-links", renderCategoryLinks);
    UI.render("category-heading", () => UI.SectionHeading({ id: "category-grid-title", title: "記事一覧" }));
  }

  /* ---------- 3. 記事一覧（Home / Category 共通） ---------- */

  const grid = document.querySelector("#article-grid");
  const pageSize = 6;
  let visibleCount = pageSize;

  function currentQuery() {
    const input = document.querySelector("#article-search");
    return (input ? input.value : params.get("q") || "").trim().toLocaleLowerCase("ja");
  }

  function visibleArticles() {
    const query = currentQuery();
    const source = UI.sites().list.filter((article) =>
      ctx.current === "all" || article.category === ctx.current);
    if (!query) return source;
    return source.filter((article) =>
      `${article.title} ${article.excerpt} ${UI.categoryLabel(article.category)} ${article.author}`
        .toLocaleLowerCase("ja").includes(query));
  }

  function renderArticles() {
    if (!grid) return;
    const filtered = visibleArticles();
    const shown = filtered.slice(0, visibleCount);
    grid.replaceChildren(...shown.map((article) =>
      UI.ArticleCard(article, page === "home" ? "list" : undefined)));

    const status = document.querySelector("#results-status");
    const hasQuery = Boolean(currentQuery());
    if (status) {
      status.textContent = hasQuery || ctx.current !== "all"
        ? `${filtered.length}件の記事`
        : "";
    }
    const empty = document.querySelector("#empty-state");
    if (empty) {
      empty.hidden = filtered.length > 0;
      empty.replaceChildren(
        document.createTextNode(ctx.current === "all" ? "該当する記事がありません。" : "このトピックに記事がありません。"),
        document.createTextNode(" "),
        UI.el("a", { class: "text-link", href: "category.html", text: "記事一覧を見る" })
      );
    }
    const more = document.querySelector("#load-more");
    if (more) {
      const hasMore = filtered.length > shown.length;
      more.hidden = !hasMore;
      more.closest(".load-more-wrap").hidden = !hasMore;
    }
  }

  document.querySelector("#load-more")?.addEventListener("click", () => {
    visibleCount += pageSize;
    renderArticles();
  });

  document.querySelector("#article-search")?.addEventListener("input", () => {
    visibleCount = pageSize;
    renderArticles();
  });

  const searchToggle = document.querySelector(".search-toggle");
  const searchPanel = document.querySelector("#search-panel");
  const searchInput = document.querySelector("#article-search");

  function setSearchOpen(open, focus) {
    if (!searchToggle || !searchPanel) return;
    searchToggle.setAttribute("aria-expanded", String(open));
    searchPanel.hidden = !open;
    if (focus) {
      if (open) searchInput?.focus();
      else searchToggle.focus();
    }
  }

  searchToggle?.addEventListener("click", () => {
    setSearchOpen(searchPanel.hidden, searchPanel.hidden);
  });

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      setSearchOpen(true, true);
      return;
    }

    if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      setSearchOpen(true, true);
      return;
    }

    if (event.key === "Escape" && searchPanel && !searchPanel.hidden) {
      event.preventDefault();
      setSearchOpen(false, true);
    }
  });

  document.querySelector(".search-clear")?.addEventListener("click", (event) => {
    const input = document.querySelector("#article-search");
    input.value = "";
    input.focus();
    renderArticles();
  });

  document.querySelector(".header-menu-toggle")?.addEventListener("click", () => {
    const button = document.querySelector(".header-menu-toggle");
    const nav = document.querySelector("#global-nav");
    const isOpen = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!isOpen));
    nav.classList.toggle("is-open", !isOpen);
  });

  document.querySelector("#global-nav")?.addEventListener("click", (event) => {
    if (!event.target.closest("a")) return;
    document.querySelector(".header-menu-toggle").setAttribute("aria-expanded", "false");
    document.querySelector("#global-nav").classList.remove("is-open");
  });

  /* ---------- 4. 記事詳細 ---------- */

  function renderArticle() {
    const article = UI.sites().byId(params.get("slug"));
    if (!article) {
      const main = document.querySelector("#main");
      main.replaceChildren(UI.el("section", { class: "page-message page-wrap" }, [
        UI.el("h1", { text: "記事が見つかりません" }),
        UI.el("p", { text: "アドレスが正しくないか、掲載を終了した可能性があります。" }),
        UI.el("a", { class: "text-link", href: "index.html#latest", text: "記事一覧へ戻る" })
      ]));
      document.title = `記事が見つかりません | ${UI.sites().name}`;
      return;
    }

    document.title = `${article.title} | ${UI.sites().name}`;
    setMeta('meta[property="og:title"]', document.title);
    setMeta('meta[property="og:description"]', article.excerpt);
    setMeta('meta[name="description"]', article.excerpt);
    const ogImage = document.querySelector('meta[property="og:image"]');
    if (ogImage) {
      const url = new URL(article.image);
      url.searchParams.set("w", "1024");
      url.searchParams.set("h", "576");
      url.searchParams.set("fit", "crop");
      ogImage.content = url.href;
    }

    const breadcrumb = UI.el("nav", { class: "breadcrumbs", "aria-label": "パンくずリスト" }, [
      UI.el("a", { href: "index.html", text: "ホーム" }),
      UI.el("span", { "aria-hidden": "true", text: "/" }),
      UI.el("a", { href: "index.html#latest", text: "記事" }),
      UI.el("span", { "aria-hidden": "true", text: "/" }),
      UI.el("a", {
        href: `category.html?category=${encodeURIComponent(article.category)}`,
        text: UI.categoryLabel(article.category)
      })
    ]);

    const header = UI.el("header", { class: "article-header" }, [
      breadcrumb,
      UI.el("div", { class: "article-meta" }, [
        UI.el("time", { datetime: UI.dateAttr(article.date), text: article.date }),
        UI.el("span", { "aria-hidden": "true", text: "・" }),
        UI.el("span", { text: `${UI.readingMinutes(article)}分で読めます` })
      ]),
      UI.el("h1", { id: "article-title", text: article.title }),
      UI.el("div", { class: "article-byline" }, [
        UI.AuthorAvatar(article.author),
        UI.el("a", {
          class: "article-author-link",
          href: `members.html?author=${encodeURIComponent(article.author)}`,
          text: article.author
        })
      ]),
      UI.ArticleShare()
    ]);

    const figure = UI.el("figure", { class: "article-hero" },
      UI.picture(article.image, article.imageAlt, { sizes: UI.sizes.articleHero, eager: true, widths: [720, 1200, 1600] }));
    const articleBody = UI.ArticleBody(article);

    const container = document.querySelector("#article-content");
    container.replaceChildren(
      UI.el("div", { class: `article-page-layout${articleBody.toc ? " has-toc" : ""}` }, [
        header,
        figure,
        articleBody.toc,
        articleBody.body
      ]),
      UI.el("section", { class: "related-section", "aria-labelledby": "related-title" },
        UI.el("div", { class: "page-wrap" }, [
          UI.SectionHeading({ id: "related-title", title: "関連記事" }),
          UI.ArticleGrid(UI.sites().relatedOf(article, 3), { class: "related-grid" }),
          UI.el("a", { class: "text-link back-to-blog", href: "index.html#latest", text: "記事一覧へ戻る" })
        ]))
    );

    const tocLinks = [...container.querySelectorAll(".article-toc a")];
    if (tocLinks.length && "IntersectionObserver" in window) {
      const linksById = new Map(tocLinks.map((link) => [link.hash.slice(1), link]));
      const visibleHeadings = new Set();
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visibleHeadings.add(entry.target);
          else visibleHeadings.delete(entry.target);
        });
        if (!visibleHeadings.size) return;

        const activeHeading = [...visibleHeadings]
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
        tocLinks.forEach((link) => {
          const isActive = link === linksById.get(activeHeading.id);
          link.classList.toggle("is-active", isActive);
          if (isActive) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
      }, { rootMargin: "-84px 0px -70% 0px" });

      linksById.forEach((_link, id) => {
        const heading = document.getElementById(id);
        if (heading) observer.observe(heading);
      });
    }
  }

  function setMeta(selector, value) {
    const node = document.querySelector(selector);
    if (node) node.content = value;
  }

  if (page === "article") renderArticle();

  /* ---------- 5. メンバー ---------- */

  function renderMembers() {
    const target = document.querySelector("#member-grid");
    if (!target) return;
    const authors = new Map();
    for (const article of UI.sites().list) {
      const entry = authors.get(article.author) || {
        name: article.author,
        count: 0,
        categories: new Set(),
        profile: UI.sites().authorProfiles[article.author]
      };
      entry.count += 1;
      entry.categories.add(UI.categoryLabel(article.category));
      authors.set(article.author, entry);
    }
    const authorName = params.get("author");
    const selectedAuthor = authorName ? authors.get(authorName) : null;
    const heading = document.querySelector("#members-title");
    const eyebrow = document.querySelector("#members-eyebrow");
    const description = document.querySelector("#members-description");
    const profile = document.querySelector("#author-profile");
    const articlesTarget = document.querySelector("#author-articles");

    if (authorName && !selectedAuthor) {
      heading.textContent = "メンバーが見つかりません";
      description.textContent = "指定された執筆者は見つかりませんでした。";
      target.replaceChildren(UI.el("a", {
        class: "text-link",
        href: "members.html",
        text: "メンバー一覧へ戻る"
      }));
      return;
    }

    if (selectedAuthor) {
      heading.textContent = `${selectedAuthor.name}の記事`;
      eyebrow.textContent = "AUTHOR ARTICLES";
      description.textContent = selectedAuthor.profile.bio;
      document.title = `${selectedAuthor.name}の記事 | ${UI.sites().name}`;
      target.hidden = true;
      profile.hidden = false;
      profile.replaceChildren(
        UI.AuthorAvatar(selectedAuthor.name),
        UI.el("div", { class: "member-card-copy" }, [
          UI.el("p", { class: "member-role", text: selectedAuthor.profile.role }),
          UI.el("p", {
            class: "member-topics",
            text: `専門分野：${[...selectedAuthor.categories].join("・")}`
          }),
          UI.el("a", {
            class: "text-link",
            href: "members.html",
            text: "メンバー一覧へ戻る"
          })
        ])
      );
      articlesTarget.hidden = false;
      articlesTarget.replaceChildren(UI.ArticleGrid(
        UI.sites().list.filter((article) => article.author === selectedAuthor.name),
        { variant: "list", class: "author-article-list" }
      ));
      return;
    }

    target.hidden = false;
    profile.hidden = true;
    articlesTarget.hidden = true;
    target.replaceChildren(...[...authors.values()].map((author) =>
      UI.el("article", { class: "member-card" }, [
        UI.AuthorAvatar(author.name),
        UI.el("div", { class: "member-card-copy" }, [
          UI.el("h2", { text: author.name }),
          UI.el("p", { class: "member-role", text: author.profile.role }),
          UI.el("p", { class: "member-bio", text: author.profile.bio }),
          UI.el("p", {
            class: "member-topics",
            text: `専門分野：${[...author.categories].join("・")}`
          }),
          UI.el("a", {
            class: "text-link",
            href: `members.html?author=${encodeURIComponent(author.name)}`,
            text: `${author.count}件の記事を読む`
          })
        ])
      ])));
  }

  if (page === "members") renderMembers();

  /* ---------- 6. 初期化 ---------- */

  if (grid) {
    if (ctx.current !== "all" && !UI.sites().categories[ctx.current]) ctx.current = "all";
    if (params.get("q")) {
      const input = document.querySelector("#article-search");
      if (input) input.value = params.get("q");
      const panel = document.querySelector("#search-panel");
      const toggle = document.querySelector(".search-toggle");
      if (panel && toggle) {
        panel.hidden = false;
        toggle.setAttribute("aria-expanded", "true");
      }
    }
    renderArticles();
    if (page === "category") {
      const label = UI.sites().categories[ctx.current];
      const title = document.querySelector("#category-title");
      const description = document.querySelector("#category-description");
      if (title) title.textContent = label ? `${label}の記事` : "すべての記事";
      if (description) description.textContent = `${label || "すべて"}の記事を紹介します。`;
      document.title = `${label || "すべて"}の記事 | ${UI.sites().name}`;
    }
  }

  /* 共有リンク */
  document.querySelectorAll("[data-share]").forEach((link) => {
    const url = encodeURIComponent(window.location.href);
    const title = encodeURIComponent(document.title);
    link.href = link.dataset.share === "x"
      ? `https://twitter.com/intent/tweet?url=${url}&text=${title}`
      : `https://www.linkedin.com/sharing/share-offsite/?url=${url}`;
  });

  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-copy-link]");
    if (!button) return;

    const status = button.closest(".article-share").querySelector("[data-copy-link-status]");
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) {
        throw new Error("Clipboard API is unavailable");
      }
      await navigator.clipboard.writeText(window.location.href);
      status.textContent = "記事リンクをコピーしました。";
    } catch (error) {
      status.textContent = "コピーに失敗しました。アドレスバーからURLをコピーしてください。";
    }
  });

  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-copy-code]");
    if (!button) return;

    const code = button.closest(".code-block").querySelector("code").textContent;
    const status = button.parentElement.querySelector("[data-copy-status]");
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) {
        throw new Error("Clipboard API is unavailable");
      }
      await navigator.clipboard.writeText(code);
      button.textContent = "コピーしました";
      status.textContent = "コードをクリップボードにコピーしました。";
    } catch (error) {
      button.textContent = "コピーできません";
      status.textContent = "コピーに失敗しました。コードを選択してコピーしてください。";
    }
  });
})();
