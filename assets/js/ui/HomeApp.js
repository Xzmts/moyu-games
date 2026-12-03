/**
 * HomeApp.js - 首页逻辑
 * 卡片 / 分类筛选 / 搜索 / 最近游玩 / 随机一局
 * 所有展示数据来自 data/games.js，无硬编码。
 */

import { GAMES, CATEGORIES, getGame } from '../data/games.js';
import { Storage } from '../core/Storage.js';
import { components } from './components.js';

export const HomeApp = {
  mount(root) {
    this.root = root;
    this.q = '';
    this.cat = 'all';

    this._renderChips();
    this._renderRecent();
    this._renderCategories();
    this._fillBests();
    this._bind();
    this._applyFilter();
  },

  _renderChips() {
    var box = this.root.querySelector('[data-chips]');
    if (!box) return;
    box.innerHTML = CATEGORIES.map(function (c) {
      return (
        '<button class="chip' + (c.id === 'all' ? ' is-active' : '') + '"' +
        ' data-cat-chip="' + c.id + '">' + c.name + '</button>'
      );
    }).join('');
  },

  _renderRecent() {
    var section = this.root.querySelector('[data-recent-section]');
    var box = this.root.querySelector('[data-recent]');
    if (!section || !box) return;

    var recent = Storage.getRecent()
      .map(function (x) {
        return getGame(x.id);
      })
      .filter(Boolean);

    if (!recent.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    box.innerHTML = recent
      .map(function (g) {
        return components.gameCard(g, 'card-game-recent');
      })
      .join('');
  },

  _renderCategories() {
    var box = this.root.querySelector('[data-categories]');
    if (!box) return;

    box.innerHTML = CATEGORIES.filter(function (c) {
      return c.id !== 'all';
    }).map(function (c) {
      var list = GAMES.filter(function (g) {
        return g.category === c.id;
      });
      var cards = list.map(function (g) {
        return components.gameCard(g);
      }).join('');
      return (
        '<section class="cat-section" data-cat-section="' + c.id + '">' +
          '<div class="cat-head">' +
            '<h2 class="cat-title">' + c.name + '</h2>' +
            '<span class="cat-count">' + list.length + ' 款</span>' +
          '</div>' +
          '<div class="card-grid">' + cards + '</div>' +
        '</section>'
      );
    }).join('');
  },

  _fillBests() {
    this.root.querySelectorAll('[data-best-for]').forEach(function (node) {
      node.textContent = '最高 ' + Storage.getBest(node.getAttribute('data-best-for'));
    });
  },

  _bind() {
    var self = this;

    var input = this.root.querySelector('[data-search-input]');
    if (input) {
      input.addEventListener('input', function (e) {
        self.q = e.target.value || '';
        self._applyFilter();
      });
    }

    components.on(this.root, '[data-cat-chip]', 'click', function (e, el) {
      self.cat = el.getAttribute('data-cat-chip');
      self.root.querySelectorAll('[data-cat-chip]').forEach(function (chip) {
        chip.classList.toggle('is-active', chip === el);
      });
      self._applyFilter();
    });

    var randomBtn = this.root.querySelector('[data-random]');
    if (randomBtn) {
      randomBtn.addEventListener('click', function () {
        self._random();
      });
    }
  },

  _applyFilter() {
    var self = this;
    var q = this.q.trim().toLowerCase();
    var visible = 0;

    this.root.querySelectorAll('.card-game').forEach(function (card) {
      var catOk = self.cat === 'all' || card.getAttribute('data-cat') === self.cat;
      var hay = card.getAttribute('data-search') || '';
      var qOk = !q || hay.indexOf(q) >= 0;
      var show = catOk && qOk;
      card.hidden = !show;
      if (show) visible++;
    });

    this.root.querySelectorAll('.cat-section').forEach(function (sec) {
      var anyVisible = sec.querySelector('.card-game:not([hidden])');
      sec.hidden = !anyVisible;
    });

    var empty = this.root.querySelector('[data-empty]');
    if (empty) empty.hidden = visible > 0;
  },

  _random() {
    var self = this;
    var q = this.q.trim().toLowerCase();
    var list = GAMES.filter(function (g) {
      var catOk = self.cat === 'all' || g.category === self.cat;
      var hay = (g.name + ' ' + g.id + ' ' + g.tags.join(' ') + ' ' + g.catName).toLowerCase();
      return catOk && (!q || hay.indexOf(q) >= 0);
    });
    if (!list.length) return;
    var pick = list[Math.floor(Math.random() * list.length)];
    window.location.href = 'games/' + pick.id + '/index.html';
  }
};

export default HomeApp;
