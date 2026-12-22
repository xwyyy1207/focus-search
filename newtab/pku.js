// Public search links offered by the library homepage. No account or page access.
const PKU = (() => {
  const scopes = {
    catalog: ["馆藏目录", "书名、作者或 ISBN", "https://opac.lib.pku.edu.cn/search?cc_all={q}"],
    all: ["全部资源", "未名学术搜索", "https://lib.pku.edu.cn/jsym/index.htm?keyword={q}"],
    articles: ["论文与书刊", "题名、关键词或 DOI", "https://pku.summon.serialssolutions.com/#!/search?ho=t&include.ft.matches=f&l=zh-CN&q={q}"],
    thesis: ["学位论文", "检索北京大学学位论文", "https://thesis.lib.pku.edu.cn/searchPage?papertype=paper&searchKeyWord={q}"],
    database: ["数据库", "数据库名称，如中国知网", "https://dbnav.lib.pku.edu.cn/search?keywords={q}"],
    ebooks: ["电子书刊", "电子图书或期刊名称", "https://zm8lp2fe5j.search.serialssolutions.com/ejp/?libHash=ZM8LP2FE5J#/search/?searchControl=title&searchType=alternate_title_begins&criteria={q}&titleType=ALL&filterBy=All&beginPage=0&language=en-US"]
  };
  function search(value, key="catalog") {
    let query = value.trim().replace(/\s+/g, " ");
    if (key === "catalog") {
      query = query.replace(/^《([^《》]+)》$/, "$1").trim();
      const isbn=query.replace(/^ISBN(?:-1[03])?\s*[:：]?\s*/i,"").replace(/[\s-]/g,"");
      if (/^(?:97[89]\d{10}|\d{9}[0-9Xx])$/.test(isbn)) query=isbn.toUpperCase();
    }
    return scopes[key][2].replace("{q}", encodeURIComponent(query));
  }
  return {scopes, search};
})();
