/* =============================================================
   site-data.js — コンテンツデータ（唯一の情報源）
   方針: データと見せ方を分離する。本文は「ブロック配列」で持ち、
   見出し(h2/h3)・本文(p)・リスト(list)・引用(quote)・コード(code)・
   画像(figure) を構造として保持する。(設計仕様書 §7.11 / AGENTS.md §9.6)
   ============================================================= */

window.SiteData = (function () {
  "use strict";

  /* 画像: 記事の主題と一致する素材のみを使う（AGENTS.md §8）。
     alt は実際に写っている内容に基づき、素材はここで一元的に管理する。 */
  const media = {
    workspacePlant: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1200&q=85",
    personLaptopLight: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=85",
    deskLaptop: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=85",
    morningRoom: "https://images.unsplash.com/photo-1490730141103-6cac27aaab94?auto=format&fit=crop&w=1200&q=85",
    windTurbines: "https://images.unsplash.com/photo-1473341304170-971dccb5ac1e?auto=format&fit=crop&w=1200&q=85",
    toolWall: "https://images.unsplash.com/photo-1530124566582-a618bc2615dc?auto=format&fit=crop&w=1200&q=85",
    brightArchitecture: "https://images.unsplash.com/photo-1511818966892-d7d671e672a2?auto=format&fit=crop&w=1200&q=85",
    libraryShelves: "https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1200&q=85",
    naturalInterior: "https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=1200&q=85",
    codeOnLaptop: "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=1200&q=85",
    teamTable: "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1200&q=85",
    mistyHills: "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=1200&q=85",
    starryMountain: "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1200&q=85",
    sunlitValley: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1200&q=85"
  };

  const site = {
    name: "Newsblog",
    shortName: "Newsblog",
    tagline:
      "新しい技術やアイデアを、誰かの毎日に結びつける。変わりゆく時代を自分らしく歩くための視点を紹介します。",
    nav: [
      { label: "記事", hash: "#latest" },
      { label: "カテゴリー", page: "category.html" },
      { label: "メンバー", page: "members.html" },
      { label: "このメディアについて", hash: "#about" }
    ],
    legal: [
      { label: "プライバシー", href: "privacy.html" },
      { label: "利用規約", href: "terms.html" }
    ],
    contact: { label: "お問い合わせ", hash: "#about" },
    copyright: "© 2026 Newsblog",
    prSlots: {
      article: "",
      home: ""
    }
  };

  const categories = {
    technology: "テクノロジー",
    design: "デザイン",
    projects: "プロジェクト",
    ideas: "アイデア"
  };

  const categoryDescriptions = {
    technology: "新しい技術と、日々の暮らしとの関係を考えます。",
    design: "道具や場所を、使う人の視点から見つめます。",
    projects: "地域やチームから生まれる取り組みを紹介します。",
    ideas: "暮らしの習慣や考え方のヒントを届けます。"
  };

  const authorProfiles = {
    "編集部": { role: "編集チーム", bio: "テクノロジーと暮らしの交差点を担当する編集部。", image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=85", imageAlt: "編集部メンバーのプロフィール写真" },
    "佐々木 遥": { role: "プロダクトデザイナー", bio: "日常道具のインターフェース設計について書く。", image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=85", imageAlt: "佐々木 遥のプロフィール写真" },
    "森田 直子": { role: "エッセイスト", bio: "生活のリズムと習慣をテーマに執筆。", image: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=85", imageAlt: "森田 直子のプロフィール写真" },
    "高橋 悠": { role: "エネルギー企画", bio: "地域資源とコミュニティの仕組みを取材する。", image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=400&q=85", imageAlt: "高橋 悠のプロフィール写真" },
    "井上 真": { role: "アーキテクト", bio: "公共空間のデザインと使い方を観察する。", image: "https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&w=400&q=85", imageAlt: "井上 真のプロフィール写真" },
    "小林 亮": { role: "ソフトウェアエンジニア", bio: "個人の知識管理と開発ツールを書く。", image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=85", imageAlt: "小林 亮のプロフィール写真" },
    "山本 由衣": { role: "コミュニティライター", bio: "街角の取り組みを歩き回って取材する。", image: "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?auto=format&fit=crop&w=400&q=85", imageAlt: "山本 由衣のプロフィール写真" }
  };


  const articles = [
    {
      id: "feature",
      featured: true,
      category: "technology",
      title: "AIと暮らす時代に、手放したくない「考える時間」",
      excerpt: "便利さの先にあるのは、効率だけではないはず。AIとのちょうどいい距離を、日々の選択から考えます。",
      author: "編集部",
      date: "2026.10.28",
      image: media.personLaptopLight,
      imageAlt: "自然光のなか、ノートパソコンで作業する人",
      content: [
        { type: "p", text: "検索より先に要約が現れ、書き出しに困ると候補が並ぶ。AIが日常のさまざまな場面に入り込んだいま、私たちは**何を任せ、何を自分の手元に残す**のでしょうか。この文章は、新しい道具を否定するものではありません。ただ、便利さの先にあるものを一度ゆっくり見てみたい、という話です。" },
        { type: "p", text: "効率化の約束は魅力的です。同じ仕事を短い時間で終えられるなら、その分だけ空闲が生まれる。けれど実際に生まれた空闲は、往々にして別の通知で埋まります。道具が変わっても、リズムが変わらなければ、手に入るものは変わりません。" },
        { type: "h2", text: "答えをもらう速さと、問いを育てる速さ" },
        { type: "p", text: "生成AIが得意なのは、既知の断片をつないでもっともらしい答案に整えることです。だから「知っていることを整理し直す」作業には非常に強い。一方で、**そもそも何を問うべきかが決まっていない段階**では、答えが先に立つほど検討の幅が狭まります。問いは、答えよりもゆっくり立ち上がるものだからです。" },
        { type: "quote", text: "答えをもらう速度は上がる。難しいのは、問いを持ち続けるほうの速度だ。", cite: "Newsblog 編集部" },
        { type: "p", text: "そこで役に立つのが、道具ごとに「役割の境界線」を引いておくことです。境界があいまいなままだと、思考そのものが外注され、自分が何を考えていたのかを振り返れなくなります。" },
        { type: "h2", text: "任せる・残す・境界が曖昧なものを分ける" },
        { type: "list", order: false, items: [
          "**任せてよい**：事実の収集、形式の整え、複数の選択肢を一覧にする作業",
          "**手元に残す**：目的の設定、トレードオフの選択、引き受ける範囲を決めること",
          "**境界が曖昧**：文章の「語り口」。似せることはできるが、誰が責任を持つかは代行できない"
        ] },
        { type: "p", text: "この三段階を付箋で並べるだけでも、一日の使い方は変わります。大事なのは正しく分類することではなく、**分類している自覚を持つこと**です。" },
        { type: "figure", image: media.teamTable, alt: "木製テーブルにノートパソコンやノートが並び、複数人が一緒に作業している様子", caption: "誰かと声に出して検討する時間は、AIに代替されにくい部分として残っている。" },
        { type: "h3", text: "まず一週間、試せる距離感" },
        { type: "p", text: "抽象論を一段下に下げるために、編集部でやってみている運用を規則として書き出します。自分用に書き換えて使えるよう、あえて短い形式で置きます。" },
        { type: "code", lang: "text", code: "# 使う前メモ（1行）\n目的: 何を明らかにしたい？\nやらないこと: 結論を決めない / 書き始めない\n\n# 使い終わるメモ\n残った問い: （自分）\nAI由来の断片: （後で確認できる印を付ける）\n\n# 金曜チェック\n答えが増えて迷いが減ったか\n迷いが増えたなら、任せる範囲が広すぎる合図" },
        { type: "p", text: "ポイントは、**AI由来の部分を取り出せる状態にしておく**ことです。後から自分の思考と混ざって、何が分かったのか分からなくなるのを防ぐためです。" },
        { type: "h2", text: "速さの反対側にある価値" },
        { type: "p", text: "考え直す時間、書き損じる時間、誰かと話題をすれ違う時間。効率の物差しでは測りにくい、これらのロスに見える動きが、判断の手触りを育てています。道具に期待するのは、この部分を減らすことではなく、**減らさずに済む分量を調整できること**ではないでしょうか。" },
        { type: "p", text: "答えを急がず、自分で考え、誰かと話し、選び取る時間。その価値を見つめ直すことが、テクノロジーと心地よく暮らすための第一歩かもしれません。" }
      ]
    },
    {
      id: "quiet-interface",
      featured: true,
      category: "design",
      title: "「何もしない」余白が、いいアプリをつくる",
      excerpt: "機能を足すより、迷いを減らす。毎日使う道具のデザインを、余白という視点から見つめます。",
      author: "佐々木 遥",
      date: "2026.10.24",
      image: media.deskLaptop,
      imageAlt: "シンプルなデスクに置かれたノートパソコン",
      content: [
        { type: "p", text: "使いやすさは、機能の数だけでは決まりません。同じ道具を開いて、ある人は三秒で終え、ある人は三分迷う。その差をつくっているのは、たいてい**画面に何を置かなかったか**です。" },
        { type: "h2", text: "余白は「空白」ではなく「待ち時間」" },
        { type: "p", text: "デザインの仕事で余白というと、装飾的な残りの空間として扱われがちです。しかし実際には、余白には役割があります。視線を休める、グループ化した情報の関係を示す、操作の間違いを減らす。つまり余白は、**使う人が自分のペースを取り戻すための場所**です。" },
        { type: "p", text: "逆に、余白を詰めるとどうなるか。ボタンの間隔が狭くなり、タップの失敗が増える。見出しと本文の距離が縮まり、どこから読み始めるか判別しにくくなる。画面は「情報量が増えた」のではなく、「判断の回数が増えた」状態になります。" },
        { type: "quote", text: "よいインターフェースは、できることを教えない。先に、何をしなくてよいかを教える。", cite: "佐々木 遥" },
        { type: "h2", text: "迷いを減らす三段チェック" },
        { type: "p", text: "画面に要素を追加する前に、次の三つの問いを通します。全部に「はい」が返らないなら、その要素はまだ載せる時期でない。" },
        { type: "list", order: true, items: [
          "初めて触る人が、触る場所を迷わずに一つ選べるか",
          "想定した操作の順番が、左から右へ（上から下へ）自然に流れるか",
          "この要素が消えたとき、ユーザーは何を見失うか"
        ] },
        { type: "p", text: "三つ目が特に役に立ちます。「無いと困る」が説明できない要素は、後から足しても困りません。削除判断が楽になるからです。" },
        { type: "h3", text: "余白の寸法は「比」で決める" },
        { type: "p", text: "実務では、余白を絶対値ではなく関係で決めます。要素内の間隔、要素間の間隔、グループ間の間隔を **1 : 2 : 4** 程度に保つ。これだけで、線の区切りを足さなくてもまとまりが読める画面になります。" },
        { type: "code", lang: "css", code: "/* 近接の法則を寸法で表す例 */\n.item        { gap: 8px; }   /* 要素の中身 */\n.item + .item{ gap: 16px; }  /* 同じグループ内 */\n.group       { gap: 32px; }  /* グループとグループ */\n\n/* セクションの区切りは線ではなく余白で作る */\n.section     { padding-block: 96px; }\n.section h2  { margin-block-start: 0; }" },
        { type: "figure", image: media.codeOnLaptop, alt: "白いデスクのノートパソコン画面にプログラムコードが表示されている様子", caption: "寸法をトークンとしてまとめておくと、ページごとに数値がブレにくくなる。" },
        { type: "h2", text: "「何もしない」ための設計コスト" },
        { type: "p", text: "やめたことを説明するのは難しいです。追加した機能は成果として数えられますが、無くした機能は成果として現れない。だから余白は、後回しにされやすい。" },
        { type: "p", text: "それでも、情報を詰め込むのではなく、ひとつひとつの選択に意味を持たせる。そんな設計の考え方を、日々の画面づくりの手順に落としておきたいのです。" }
      ]
    },
    {
      id: "slow-morning",
      category: "ideas",
      title: "朝の15分を、自分に返す小さな習慣",
      excerpt: "通知を見る前に窓を開ける。そんなささやかな工夫が、一日のリズムを整えてくれます。",
      author: "森田 直子",
      date: "2026.10.21",
      image: media.morningRoom,
      imageAlt: "朝の光が差し込む静かな部屋",
      content: [
        { type: "p", text: "目覚めて最初の行動が画面になる日は、一日の始め方を他人に預けている気がする。そんなふうに考え始めたのは、忙しい週が続いたあと、「昨日何をしていたか」が思い出せなくなったことがきっかけでした。" },
        { type: "h2", text: "最初の15分は何に使われているか" },
        { type: "p", text: "朝の時間を配分として書いてみます。特別な道具も、大きな目標もいりません。代わりなのは、**自分の感覚が使われる順番**だけです。" },
        { type: "list", order: false, items: [
          "窓を開ける／光の量を確認する：2分",
          "飲み物を沸かし、座る：5分",
          "昨日の自分に一行だけ書く：3分",
          "残りの5分で、今日の予定を声に出す"
        ] },
        { type: "quote", text: "続けられる習慣は、小さい。大きく始めると、三日で終わる。", cite: "森田 直子" },
        { type: "p", text: "ここで大事なのは、内容を評価しないことです。「一行」が目安なら、一行で足りない日があっていい。足りない日を失敗にすると、習慣は長く持ちません。" },
        { type: "h2", text: "やってみるための短い手順" },
        { type: "code", lang: "text", code: "morning/\n  01-カーテンを開ける        # 光を確認するだけ\n  02-飲み物を一杯            # 座る場所を決める\n  03-一行だけ書く            # 箇条書き・絵文字でもよい\n  99-できなかった日           # 理由を一行残す（評価しない）" },
        { type: "p", text: "この形式で置いておくと、「できなかった日」も記録として残ります。欠損ではなく情報になるため、三日坊主で止まりにくくなります。" },
        { type: "figure", image: media.mistyHills, alt: "朝もやに包まれて重なる山並み", caption: "光の量だけで調子の変わる朝がある。体調の判断も、同じくらい物理的な条件から始まる。" },
        { type: "h3", text: "続かない日は、条件が合っていない" },
        { type: "p", text: "三日もたなかった週があれば、時間を変えます。朝に無理があるなら、夜の下がり際に五行だけ書く。習慣の失敗は意志の問題ではなく、設定の問題です。体の調子が落ちる時間帯に新しいルールを置くと、まず崩れます。" },
        { type: "p", text: "続いている週だけは記録せず、崩れた週の条件だけを書く。この順番にすると、翌週に直せることが自然に残ります。" },
        { type: "h2", text: "通知より先に、自分の順番を決める" },
        { type: "p", text: "この15分は、効率のための習慣ではありません。同じ朝を速く終わらせるためではなく、**その日に自分がどこから始めるかを決めておく**ための場所です。" },
        { type: "p", text: "続けられる小さな習慣が、忙しい一日のなかに自分の居場所をつくります。まずは窓を開ける二分から初めてみてはどうでしょうか。" }
      ]
    },
    {
      id: "local-energy",
      featured: true,
      category: "projects",
      title: "まちの電気を、まちでつくるという選択",
      excerpt: "地域の小さな発電所から始まる、エネルギーとコミュニティの新しい関係。",
      author: "高橋 悠",
      date: "2026.10.17",
      image: media.windTurbines,
      imageAlt: "夕暮れの空を背景に並ぶ風力発電機",
      content: [
        { type: "p", text: "エネルギーを遠くから運ぶだけでなく、地域の資源を生かして地域でつくる。そんな取り組みが、各地で少しずつ広がっています。取材で感じる共通点は、**発電の仕組みより、続ける仕組み**の方が難しいという点です。" },
        { type: "h2", text: "小さな発電所が抱える三つの課題" },
        { type: "list", order: true, items: [
          "資金：初期費用を誰が、どのくらいの期間負担するか",
          "土地と景観：設置場所の合意形成と、近隣への見え方",
          "運用：専門人材が不足する地域で、誰が点検するか"
        ] },
        { type: "p", text: "三つとも技術の問題ではなく、関係性の問題です。だからこそ、成功している事例は総じて「参加の入り口」を細く、そして多く作っています。" },
        { type: "quote", text: "出資できる人だけが関わる仕組みは、地域の半分を取り残す。", cite: "地域エネルギー組合の担当者" },
        { type: "h2", text: "住民参加を設計に落とす" },
        { type: "p", text: "たとえば出資一口を十万円ではなく、千円単位に刻む。金額だけでなく、**手間での参加**を認める設計もあります。発電所の周りの草刈り、データの公開、学校への説明。これらを「貢献」として数えられると、参加の敷居が下がります。" },
        { type: "code", lang: "text", code: "参加の入口（実例から）\n  金額   : 一口千円 / 年払い / 契約不要\n  場所   : 月一回、清掃と見回り2時間\n  情報   : 発電量を毎月公開（グラフ1枚）\n  説明   : 出張授業を年二回\n  意思決定: 年一度の総会、書面提出も可" },
        { type: "p", text: "公開する情報の粒度も重要です。発電量を月一回、A4一枚で出せるかどうか。数字が毎年和暦でまとまっていると、地域の人は「うちの電気」として感じられません。" },
        { type: "figure", image: media.sunlitValley, alt: "雲間から光が差す、崖と道のある緑の谷", caption: "送電の距離が長い地域ほど、自給の議論は「いつ切れるか」より「誰が決めるか」に寄っていく。" },
        { type: "h3", text: "始める側が最初にやること" },
        { type: "p", text: "多くの事例が先に手がけているのは、設備ではなく**対話の量**です。年一回の総会だけでは足りません。説明の場を四回、意見を出す場を二回、作業を一緒にする場を何度、と先に決めてしまう。参加の形を分けておくと、関わり方を選びやすくなります。" },
        { type: "p", text: "数字の報告を一枚のグラフにまとめるのも、同じ対話のための準備です。細部を載せるほど、読まれません。" },
        { type: "h2", text: "地域にお金が循環するということ" },
        { type: "p", text: "電力の売上が域外に流出しない構造を作る。それ自体が目的化すると怪しくなりますが、**使った場所が分かる**状態は、公共の仕組みに対する信頼を取り戻します。" },
        { type: "p", text: "発電の仕組みだけでなく、住民が関わることで生まれるつながりや、地域にお金が循環する仕組みにも注目していきたいと思います。" }
      ]
    },
    {
      id: "repair-culture",
      category: "ideas",
      title: "直して使う、その先にある心地よさ",
      excerpt: "壊れたものをすぐに買い替えない。ものとの付き合い方を変える、リペア文化の広がり。",
      author: "編集部",
      date: "2026.10.12",
      image: media.toolWall,
      imageAlt: "工具がきれいに並べられた作業台",
      content: [
        { type: "p", text: "壊れたら終わりではなく、手を入れて使い続ける。修理の時間は、もののつくりや自分の暮らしを知る時間でもあります。近所の修理店に持ち込むハードルは年々下がっており、いまや「直せる店がある」は、買うときの判断基準にもなっています。" },
        { type: "h2", text: "買い替えが安すぎる、という状態" },
        { type: "p", text: "修理より新品が安い場面は多くあります。価格だけを見ると合理ですが、その安さには**分解できるか、部品がいつまで手に入るか**のコストが含まれていません。含まれていないので、買ったあとには修理の難しさとして跳ね返ります。" },
        { type: "quote", text: "長く使うとは、直すことより、直せる状態で置いておくことだ。", cite: "Newsblog 編集部" },
        { type: "h2", text: "ものを選ぶときに確認している三つのこと" },
        { type: "list", order: false, items: [
          "ネジが見えるか（接着と糊で閉じられていないか）",
          "消耗部品が単独で販売されているか",
          "修理実績が公開されているか（店舗・メーカーどちらでも）"
        ] },
        { type: "code", lang: "text", code: "修理相談前に用意するもの\n  1. 型番（裏面・内側・バッテリー下を確認）\n  2. 購入時期と販売元\n  3. 症状の動画（15秒、音が出るものは音優先）\n  4. 分解済みなら、ネジを区分けした写真" },
        { type: "p", text: "この四点を揃えると、**見積りの往復が一回で済む**ことが多いです。職人側にとっても、不具合の切り分けが速くなります。" },
        { type: "figure", image: media.naturalInterior, alt: "自然素材を生かしたシンプルな室内空間", caption: "直して使い続ける前提で選んだものは、部屋の空気ごと落ち着いて見えることが多い。" },
        { type: "h3", text: "直す前に、置く場所を決める" },
        { type: "p", text: "壊れたものを机の上に置いたままにすると、そのまま処分されることが多いものです。私たちは**壊れたものを置く箱**を一か所決めておきます。箱の中身を月一回見直すと、本当に直したいものだけが残っていきます。" },
        { type: "p", text: "この分け方で買い替えが減るわけではありません。ただ、処分の判断を一回遅らせることができます。" },
        { type: "h2", text: "リペアが文化になるとき" },
        { type: "p", text: "修理を個人技にするか、開かれた文化にするか。その分かれ目になっているのが、**場所と情報の公開**です。工具を貸し出すスペース、修理の記録を共有するノート、修理可能な品目のリスト。こうしたものが町のひとつずつ増えています。" },
        { type: "p", text: "修理をひらかれた文化にするための場所や、つくり手の工夫をたどりながら、長く使うことの豊かさを考えていきます。" }
      ]
    },
    {
      id: "public-space",
      category: "design",
      title: "誰にとっても居心地のいい場所を考える",
      excerpt: "ベンチの向きや通路の幅。まちの小さなデザインが、人の過ごし方を変えていきます。",
      author: "井上 真",
      date: "2026.10.08",
      image: media.brightArchitecture,
      imageAlt: "光の差し込む開放的な建築空間",
      content: [
        { type: "p", text: "公共の場所は、目的地へ向かうためだけにあるのでしょうか。少し座れる場所、立ち止まれる余白があるだけで、まちの景色は変わります。設計の現場でよく見るのは、**移動の効率だけで決まった空間**が、後に使われなくなる事例です。" },
        { type: "h2", text: "立ち止まれるかどうかは、寸法で決まる" },
        { type: "p", text: "人の流れを確保しつつ、腰を下ろせる場所を残す。この二つは対立しません。通路有効幅に余裕を持たせ、そこから**はみ出す位置**に座面を置けばよいのです。" },
        { type: "list", order: false, items: [
          "通路の有効幅は、すれ違いに必要な寸法を先に確保",
          "座面は通路の延長に置かず、段差や植栽で役割を分ける",
          "背もたれのある席を全体の三分の一以上残す（長く居られる人基準）",
          "屋根の有無だけでなく、雨の吹き込み方向を確認"
        ] },
        { type: "quote", text: "使い方は、ルールではなく寸法から決まる。", cite: "井上 真" },
        { type: "h2", text: "「誰でも」は、観察からしか作れない" },
        { type: "p", text: "年齢や身体の違いにかかわらず、誰もが自然に過ごせる空間づくりは、想定では完成しません。私たちは設計前に、その場所を**三日間の別々の時間帯**で記録します。" },
        { type: "code", lang: "text", code: "観察メモ（30分）\n  時刻        : 8:00 / 13:00 / 18:00\n  滞留人数    : 座る／立つ／歩く を分けて数える\n  使われた席  : どの席が空いたままか\n  回避された場所: 段差・日差し・風の通り\n  特記        : 会話が生まれた位置" },
        { type: "figure", image: media.workspacePlant, alt: "植物とノートパソコンのある明るいワークスペース", caption: "屋内でも室外でも、「少し座れる」の条件は同じくらい細かい寸法で決まる。" },
        { type: "h3", text: "まず「座れない場所」から直す" },
        { type: "p", text: "居心地の良さの議論は、とかく装飾や緑に向かいます。しかし効果が出やすいのは、意外に**座れる場所の確保**です。荷物を置ける幅、足元の安定、背を預けられる面。この三つが無いベンチは、結局、休憩に使われません。" },
        { type: "p", text: "既存の空間に三つを足すのは、新しい施設を作るより予算が小さく、早く試せます。" },
        { type: "h2", text: "小さな修正が、使い方の幅を作る" },
        { type: "p", text: "ベンチの角度を五度変える、ゴミ箱の位置を見直す。そんな小さな修正が、実際の使用時間を大きく変えます。**正解を決めて設計するより、直しやすい形で開放する**方が、まちの場所には合っているのです。" },
        { type: "p", text: "身近な風景から、空間づくりのヒントを探り続けます。" }
      ]
    },
    {
      id: "digital-garden",
      category: "technology",
      title: "自分だけの「デジタルの庭」を育てる",
      excerpt: "流れていく情報から、残しておきたい知識へ。個人の記録を無理なく続ける方法を探ります。",
      author: "小林 亮",
      date: "2026.10.03",
      image: media.workspacePlant,
      imageAlt: "植物とノートパソコンのある明るいワークスペース",
      content: [
        { type: "p", text: "情報を集めるだけでなく、自分の言葉で整理して、あとから育て直す。そんな個人の知識管理が、仕事や学びの景色を変えています。立派なシステムをつくる必要はありません。毎日続けられる形の方が、結果的に大きく育ちます。" },
        { type: "h2", text: "投稿と庭は、逆向きの作業" },
        { type: "p", text: "SNSやチャットでの情報収集は**時間軸**です。新しい順に流れていき、探すと古いものから消えます。一方、個人の記録は**空間**に並べます。置いた場所がそのまま検索結果になり、関連した場所同士が近づいていきます。" },
        { type: "quote", text: "保存は取り出す場所を決めてから行う。決めずに保存したものの大半は、二度と開かれない。", cite: "小林 亮" },
        { type: "h2", text: "三分類だけ先に決める" },
        { type: "p", text: "フォルダやタグを細かく作ると、迷う回数が減るどころか増えます。私たちは先に**三つの置き場所**だけ決めます。" },
        { type: "list", order: true, items: [
          "inbox — まだ判断していないもの。定期に見直す前提で、溜めてよい",
          "notes — 自分の言葉で書いた一行以上のメモ",
          "references — 出典が明確で、そのまま引用できるもの"
        ] },
        { type: "p", text: "分類に迷ったら inbox に置く。この一貫性だけで、記録は「入ったのに見つからない」状態から抜け出します。" },
        { type: "h3", text: "育て直すための最低限の工具" },
        { type: "p", text: "ツールはテキストファイルと検索が使える環境、この二つがあれば十分です。以下は実際に置いているリポジトリの形です。" },
        { type: "code", lang: "bash", code: "garden/\n  inbox/            # 判断待ち。毎週金曜に空にする\n  notes/\n    2026-10-03-ai-distance.md   # 一行目 = タイトル\n  references/       # 日付と出典を先頭に書く\n  templates/post.md  # 書く場所を固定するための枠\n\n# 検索は全文。タグで探さない\ngrep -rn \"考える時間\" garden/notes" },
        { type: "p", text: "タグ付けを省く理由は、**タグの維持コストが後から効いてくる**からです。検索で足りるなら、分類を増やさない方が寿命が長くなります。" },
        { type: "figure", image: media.deskLaptop, alt: "シンプルなデスクに置かれたノートパソコン", caption: "書く場所と保存する場所を固定しておくと、考える作業に集中できる時間が長くなる。" },
        { type: "h2", text: "庭は、使った分だけ形が変わる" },
        { type: "p", text: "三か月前に書いた一行が、今は別の話につながっている。そういう変化が起きるのが、空間として残した記録の面白さです。情報は自分のものにするための工夫を、毎日続けられる範囲で置いておきましょう。" }
      ]
    },
    {
      id: "community-library",
      category: "projects",
      title: "本棚からはじまる、小さなコミュニティ",
      excerpt: "本を持ち寄り、感想を交わす。街角の小さな図書室が人と人をつないでいます。",
      author: "山本 由衣",
      date: "2026.09.27",
      image: media.libraryShelves,
      imageAlt: "木の本棚に本が並ぶ図書室",
      content: [
        { type: "p", text: "本を借りるだけでなく、誰かのおすすめに出会い、気軽に言葉を交わす。地域の小さな図書室には、公共施設とは少し違う居場所の可能性があります。取材した三か所に共通していたのは、**運営の負担を小さく保つ工夫**でした。" },
        { type: "h2", text: "貸出カードを作らない理由" },
        { type: "p", text: "多くの小さな図書室は、登録も延滞管理もしていません。「持ち帰ったら、返す気になる日に持ってくる」。この前提を公にしているため、**利用の心理的な敷居が下がり**、逆に返却率が落ちないと言います。" },
        { type: "quote", text: "管理できない仕組みは作らない。できる範囲で回す方が、長く続く。", cite: "地域の図書室ボランティア" },
        { type: "h2", text: "本棚が対話になる四つの仕掛け" },
        { type: "list", order: false, items: [
          "**一冊につき一行**：感想用カードを必ず添える。書かずに借りてもよい",
          "**おすすめ棚**：棚札に人の名前を書く。推薦者が見える形にする",
          "**迷い棚**：積ん読を置ける場所。誰かの山がそのまま棚になる",
          "**季節の並び**：分類を変えず、棚の順番だけ入れ替える"
        ] },
        { type: "code", lang: "text", code: "# 感想カードの様式\n本名 : ／ 借りた日 : ／ 一行目 : （空欄可）\n例）  借りた日に雨だったことだけを覚えている。" },
        { type: "p", text: "様式をこれほど単純にするのは、**書く負担を減らした分だけ、参加してくれる人が増える**からです。行数の制限は無くても、一行目の誘導で十分動きます。" },
        { type: "figure", image: media.brightArchitecture, alt: "光の差し込む開放的な建築空間", caption: "開かれたつくりは、入る前の心理的な負担を確実に減らす。" },
        { type: "h3", text: "棚を減らす日も必要" },
        { type: "p", text: "本は増えます。増えた分だけ整理が追いつかなくなるので、**棚を絞る日**を決めています。半年に一度、一年で借りられなかった棚を一列分、次の場所へ送る。増やすルールより、減らすルールの方が運営を楽にします。" },
        { type: "p", text: "送った先でもう一度並べられるので、廃棄にはなりません。図書室同士の往来が生まれると、参加者の持ち込みにも緩さが生まれます。" },
        { type: "h2", text: "続けていくための、小さな段取り" },
        { type: "p", text: "本棚を通じて生まれるつながりと、続けていくための工夫を訪ねると、運営はだいたい**月二回・二時間**に収まっていました。増やさないこと自体が設計です。" }
      ]
    },
    {
      id: "circular-design",
      category: "design",
      title: "循環する素材から、ものづくりを見直す",
      excerpt: "素材の選び方ひとつで、製品の未来は変わる。循環を前提にしたデザインの現在地。",
      author: "編集部",
      date: "2026.09.19",
      image: media.naturalInterior,
      imageAlt: "自然素材を生かしたシンプルな室内空間",
      content: [
        { type: "p", text: "つくって、使って、捨てる。その一方向の流れを見直し、素材が何度も活用されることを前提に設計する動きが広がっています。デザインの仕事としては、**形を決める前に、ばらす順序を決める**段階が増えたということです。" },
        { type: "h2", text: "素材の来歴を知ることから始める" },
        { type: "p", text: "製品情報に、素材の産地と混合率、次の利用先が書かれているケースが増えてきました。書かれていなくても、設計側が分かる方法を用意しておけます。" },
        { type: "list", order: true, items: [
          "素材を単一に寄せる（複合材を減らす）",
          "接合方法を開示する（ネジ／かぎ／接着）",
          "色や仕上げを材料名で記録する",
          "分解のしやすさを評価項目に加える"
        ] },
        { type: "quote", text: "リサイクルできるかどうかより、分解できるかどうか。", cite: "プロダクトデザイナー" },
        { type: "h2", text: "分解設計のチェックリスト" },
        { type: "code", lang: "text", code: "分解チェック（製品ごと）\n  [ ] 必要工具が一点で済むか（+ネジ統一）\n  [ ] 接着面積が全体の何%か\n  [ ] 素材境界に色／刻印があるか\n  [ ] 部品寿命の差を設計で分けているか\n        （消耗部だけ先に外れる並び）\n  [ ] 外した部品をそのまま置ける形状か" },
        { type: "p", text: "最後に置いている項目は、実際の利用者ではなく回収する人向けの確認です。**分解後の扱いまで含めて初めて、デザインが完結します**。" },
        { type: "figure", image: media.toolWall, alt: "工具がきれいに並べられた作業台", caption: "直して使う前提の設計は、工具が揃う場所の文化とも繋がっている。" },
        { type: "h3", text: "部品寿命の差を設計として扱う" },
        { type: "p", text: "ひとつの製品の中で、電池だけが三年で、ほかは十年持つ。この差を無視すると、製品全体が廃棄されます。だから私たちは、**先に劣る部品だけを外せる並び**を作ることを推奨しています。ケースの中で電池にアクセスできるかどうか。この一点が寿命の差になります。" },
        { type: "p", text: "逆に、見た目一体化を売る製品もあります。どちらを選ぶかは、使う人の想定使用寿命が決めるべき判断です。" },
        { type: "h2", text: "製品を長く使い、次の役割へつなぐ" },
        { type: "p", text: "素材の来歴を知ることから始めて、製品を長く使い、役割が変わっても手元に残せる形にすること。循環を前提にしたデザインの現在地は、まだ途中ですが、確実に「ばらす設計」の方向に動いています。" }
      ]
    }
  ];

  /* --- CMSブリッジ: Kotobukiプレビュー時は親フレームの管理データを使用 --- */
  const raw = { site, categories, categoryDescriptions, authorProfiles, media, articles };
  const D = window.__CMS_RAW__ || raw;

  /* --- 参照ヘルパ --- */
  function all() {
    return D.articles;
  }

  function byId(id) {
    return D.articles.find((item) => item.id === id) || null;
  }

  function featured() {
    return D.articles.find((item) => item.featured) || D.articles[0];
  }

  function featuredStories() {
    const lead = featured();
    return D.articles.filter((item) => item.featured && item.id !== lead.id).slice(0, 2);
  }

  function inCategory(category) {
    if (!category || category === "all") return D.articles;
    return D.articles.filter((item) => item.category === category);
  }

  function relatedOf(article, limit) {
    const others = D.articles.filter((item) => item.id !== article.id);
    return others
      .filter((item) => item.category === article.category)
      .concat(others.filter((item) => item.category !== article.category))
      .slice(0, limit || 3);
  }

  function bodyText(article) {
    return article.content
      .map((block) => {
        if (block.type === "figure") return "";
        if (block.type === "code") return block.code;
        if (block.type === "list") return block.items.join("");
        return (block.text || "") + (block.cite || "");
      })
      .join("");
  }

  function categoryList() {
    return Object.keys(D.categories).map((id) => ({
      id: id,
      label: D.categories[id],
      description: (D.categoryDescriptions || {})[id]
    }));
  }

  return {
    site: D.site,
    categoryList: categoryList,
    categories: D.categories,
    categoryDescriptions: D.categoryDescriptions,
    authorProfiles: D.authorProfiles,
    media: D.media,
    all: all,
    byId: byId,
    featured: featured,
    featuredStories: featuredStories,
    inCategory: inCategory,
    relatedOf: relatedOf,
    bodyText: bodyText
  };
})();
