/**
 * 公式渲染组件
 * 通过预渲染 PNG 图片展示 LaTeX 公式，支持普通和重点(highlight)两种样式
 */
Component({
  properties: {
    // 公式图片路径，如 /assets/formulas/s1_standing_wave.png
    src: {
      type: String,
      value: ''
    },
    // 是否为重点公式（带左边框装饰）
    highlight: {
      type: Boolean,
      value: false
    },
    // 公式下方注释文字
    note: {
      type: String,
      value: ''
    }
  },

  data: {
    loaded: false,
    error: false
  },

  methods: {
    onLoad: function() {
      this.setData({ loaded: true, error: false });
    },

    onError: function() {
      console.warn('[formula-renderer] Image load failed:', this.data.src);
      this.setData({ error: true });
    }
  }
});
