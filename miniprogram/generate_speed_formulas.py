"""
生成声速计算相关的公式图片
"""
import matplotlib.pyplot as plt
import matplotlib
from pathlib import Path
matplotlib.rcParams['mathtext.fontset'] = 'cm'
matplotlib.rcParams['font.family'] = 'serif'

def render_formula(filename, formula, highlight=False, dpi=200):
    """渲染单个公式为PNG图片"""
    fig, ax = plt.subplots(figsize=(8, 1.2 if not highlight else 1.5))
    
    # 背景色
    bg_color = '#f5f5f5' if not highlight else '#faf8f5'
    fig.patch.set_facecolor(bg_color)
    ax.set_facecolor(bg_color)
    
    # 渲染公式
    color = '#0c0a09'
    ax.text(0.5, 0.5, formula, fontsize=22 if not highlight else 26, 
            ha='center', va='center', color=color,
            transform=ax.transAxes)
    
    # 如果是高亮公式，添加左边框效果
    if highlight:
        ax.spines['left'].set_color('#c8b8e0')
        ax.spines['left'].set_linewidth(4)
        ax.spines['right'].set_visible(False)
        ax.spines['top'].set_visible(False)
        ax.spines['bottom'].set_visible(False)
    else:
        ax.axis('off')
    
    plt.tight_layout(pad=0.1)
    out_dir = Path(__file__).resolve().parent / 'assets' / 'formulas'
    out_dir.mkdir(parents=True, exist_ok=True)
    plt.savefig(out_dir / filename,
                dpi=dpi, bbox_inches='tight', facecolor=bg_color)
    plt.close()
    print(f"Generated: {filename}")

# 声速计算相关公式
formulas = [
    # 基本关系
    ("s1_wave_speed.png", r"$v = f \lambda$", False),
    # 驻波条件
    ("s1_standing_condition.png", r"$L = n \frac{\lambda}{2}, \quad n = 1, 2, 3, \ldots$", False),
    # 声速公式（核心）
    ("s1_speed_formula.png", r"$v = \frac{2f_n L}{n}$", True),
    # 基频与谐频关系
    ("s1_fundamental.png", r"$f_1 = \frac{v}{2L}$", False),
    ("s1_harmonic.png", r"$f_n = n f_1 = \frac{nv}{2L}$", False),
    # 波长计算
    ("s1_wavelength.png", r"$\lambda_n = \frac{2L}{n}$", False),
]

for filename, formula, highlight in formulas:
    render_formula(filename, formula, highlight)

print("All speed formulas generated!")
