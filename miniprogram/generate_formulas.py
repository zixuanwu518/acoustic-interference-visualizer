"""
公式图片预渲染脚本
将 LaTeX 公式渲染为高清 PNG 图片，供微信小程序 <image> 组件直接展示
设计风格：ElevenLabs Editorial — off-white canvas (#f5f5f5), warm ink (#0c0a09)
"""

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import os

# ==================== 全局配置 ====================
OUT_DIR = os.path.join(os.path.dirname(__file__), 'assets', 'formulas')
DPI = 200
BG_COLOR = '#fafafa'   # canvas-soft
INK_COLOR = '#0c0a09'  # ink

# ==================== 公式定义 ====================
# 格式: (文件名, LaTeX公式, 显示行号)
FORMULAS = [
    # ---- 第1节：概念引入 ----
    ('s1_standing_wave', r'\psi = A\sin(kx - \omega t) + A\sin(kx + \omega t) = 2A\sin(kx)\cos(\omega t)', 1),
    ('s1_node_pos', r'x_{\text{node}} = \frac{n\pi}{k}, \quad n = 0, 1, 2, \ldots', 2),
    ('s1_antinode_pos', r'x_{\text{antinode}} = \frac{(2n+1)\pi}{2k}, \quad n = 0, 1, 2, \ldots', 3),
    ('s1_boundary_pde', r'\frac{\partial^2\psi}{\partial t^2} = v^2\frac{\partial^2\psi}{\partial x^2}', 4),

    # ---- 第2节：离散系统 ----
    ('s2_force_left', r'F_{j,L} = T\frac{\psi_j - \psi_{j-1}}{a}', 5),
    ('s2_force_right', r'F_{j,R} = T\frac{\psi_{j+1} - \psi_j}{a}', 6),
    ('s2_newton2', r'm\ddot{\psi}_j = \frac{T}{a}(\psi_{j+1} - 2\psi_j + \psi_{j-1})', 7),
    ('s2_eigenmode', r'A_j = \beta^j = e^{ikja}', 8),
    ('s2_dispersion', r'\omega^2 = \frac{4T}{ma}\sin^2\frac{ka}{2}', 9),

    # ---- 第3节：连续极限与波动方程 + 分离变量法 ----
    ('s3_taylor_plus', r'A(x + a) = A(x) + a\frac{\partial A}{\partial x} + \frac{a^2}{2}\frac{\partial^2 A}{\partial x^2} + \cdots', 10),
    ('s3_taylor_minus', r'A(x - a) = A(x) - a\frac{\partial A}{\partial x} + \frac{a^2}{2}\frac{\partial^2 A}{\partial x^2} - \cdots', 11),
    ('s3_key_identity', r'A(x+a) - 2A(x) + A(x-a) \approx a^2\frac{\partial^2 A}{\partial x^2}', 12),
    ('s3_discrete_eq', r'\frac{\partial^2\psi}{\partial t^2} = \frac{T}{ma^2}\left[\psi(x+a) - 2\psi(x) + \psi(x-a)\right]', 13),
    ('s3_wave_eq', r'\frac{\partial^2\psi}{\partial t^2} = v^2\frac{\partial^2\psi}{\partial x^2}', 14),
    ('s3_wave_speed', r'v = \sqrt{\frac{T}{\rho_L}}', 15),
    ('s3_separation', r'\psi(x,t) = A(x) \cdot B(t)', 16),
    ('s3_separated', r'\frac{\ddot{B}(t)}{B(t)} = v^2\frac{A''(x)}{A(x)} = -\omega^2', 17),
    ('s3_time_ode', r'\ddot{B} + \omega^2 B = 0', 18),
    ('s3_spatial_ode', r"A'' + k^2 A = 0, \quad k = \omega / v", 19),
    ('s3_time_sol', r'B(t) = B_0\cos(\omega t + \phi)', 20),
    ('s3_spatial_sol', r'A(x) = A_0\sin(kx + \alpha)', 21),

    # ---- 第4节：边界条件 ----
    ('s4_bc_ff', r'\psi(0,t) = 0, \quad \psi(L,t) = 0', 22),
    ('s4_bc_freedree', r'\psi(0,t) = 0, \quad \left.\frac{\partial\psi}{\partial x}\right|_{x=L} = 0', 23),
    ('s4_bc_freefree', r'\left.\frac{\partial\psi}{\partial x}\right|_{x=0} = 0, \quad \left.\frac{\partial\psi}{\partial x}\right|_{x=L} = 0', 24),
    ('s4_ff_quant', r'k_n = \frac{n\pi}{L}, \quad n = 1, 2, 3, \ldots', 25),
    ('s4_ff_mode', r'A_n(x) = \sin\frac{n\pi x}{L}', 26),
    ('s4_ff_freq', r'\omega_n = vk_n = \frac{n\pi v}{L}', 27),
    ('s4_freedree_quant', r'k_n = \frac{(2n-1)\pi}{2L}, \quad n = 1, 2, 3, \ldots', 28),
    ('s4_freedree_mode', r'A_n(x) = \sin\frac{(2n-1)\pi x}{2L}', 29),
    ('s4_freefree_quant', r'k_n = \frac{n\pi}{L}, \quad n = 0, 1, 2, \ldots', 30),

    # ---- 第5节：综合应用 ----
    ('s5_disp_cont', r'\omega = vk \quad (\mathrm{continuous})', 31),
    ('s5_disp_disc', r'\omega = 2\sqrt{\frac{T}{ma}}\left|\sin\frac{ka}{2}\right| \quad (\mathrm{discrete})', 32),
    ('s5_quantum_well', r'\psi_n(x) = \sqrt{\frac{2}{L}}\sin\frac{n\pi x}{L}', 33),
    ('s5_fundamental', r'f_1 = \frac{v}{2L} = \frac{1}{2L}\sqrt{\frac{T}{\rho_L}}', 34),
    ('s5_harmonics', r'f_n = n \cdot f_1 = \frac{n}{2L}\sqrt{\frac{T}{\rho_L}}', 35),
]


def render_formula(latex_str, filename, out_dir=OUT_DIR):
    """将单个 LaTeX 公式渲染为 PNG 图片"""
    fig, ax = plt.subplots(figsize=(0.01, 0.01))
    ax.set_axis_off()
    fig.set_facecolor(BG_COLOR)

    text = ax.text(
        0.5, 0.5, f'${latex_str}$',
        transform=ax.transAxes,
        fontsize=18,
        color=INK_COLOR,
        ha='center', va='center',
        math_fontfamily='cm'
    )

    fig.savefig(
        os.path.join(out_dir, f'{filename}.png'),
        dpi=DPI,
        bbox_inches='tight',
        pad_inches=0.15,
        facecolor=BG_COLOR,
        edgecolor='none'
    )
    plt.close(fig)


def render_boxed_formula(latex_str, filename, out_dir=OUT_DIR):
    """将 LaTeX 公式渲染为带框的 PNG 图片（用于重点公式）"""
    fig, ax = plt.subplots(figsize=(0.01, 0.01))
    ax.set_axis_off()
    fig.set_facecolor(BG_COLOR)

    text = ax.text(
        0.5, 0.5, f'$\\boxed{{{latex_str}}}$',
        transform=ax.transAxes,
        fontsize=20,
        color=INK_COLOR,
        ha='center', va='center',
        math_fontfamily='cm'
    )

    fig.savefig(
        os.path.join(out_dir, f'{filename}.png'),
        dpi=DPI,
        bbox_inches='tight',
        pad_inches=0.2,
        facecolor=BG_COLOR,
        edgecolor='none'
    )
    plt.close(fig)


if __name__ == '__main__':
    os.makedirs(OUT_DIR, exist_ok=True)

    # 渲染所有公式
    for filename, latex, idx in FORMULAS:
        try:
            render_formula(latex, filename)
            fpath = os.path.join(OUT_DIR, f'{filename}.png')
            size_kb = os.path.getsize(fpath) / 1024
            print(f'  [{idx:02d}] {filename}.png ({size_kb:.1f} KB)')
        except Exception as e:
            print(f'  [{idx:02d}] {filename} FAILED: {e}')

    # 重点公式用加粗下划线样式渲染（matplotlib不支持\boxed）
    # 改为用矩形框绘制在CSS中实现，这里只渲染公式本身，加_highlight后缀
    HIGHLIGHTED = [
        ('s3_key_identity_hl', r'A(x+a) - 2A(x) + A(x-a) \approx a^2\frac{\partial^2 A}{\partial x^2}'),
        ('s3_wave_eq_hl', r'\frac{\partial^2\psi}{\partial t^2} = v^2\frac{\partial^2\psi}{\partial x^2}'),
        ('s2_dispersion_hl', r'\omega^2 = \frac{4T}{ma}\sin^2\frac{ka}{2}'),
        ('s4_ff_quant_hl', r'k_n = \frac{n\pi}{L}, \quad n = 1, 2, 3, \ldots'),
        ('s4_ff_mode_hl', r'A_n(x) = \sin\frac{n\pi x}{L}'),
        ('s4_freedree_quant_hl', r'k_n = \frac{(2n-1)\pi}{2L}'),
    ]

    print('\n--- Highlighted formulas ---')
    for filename, latex in HIGHLIGHTED:
        try:
            render_formula(latex, filename)
            fpath = os.path.join(OUT_DIR, f'{filename}.png')
            size_kb = os.path.getsize(fpath) / 1024
            print(f'  {filename}.png ({size_kb:.1f} KB)')
        except Exception as e:
            print(f'  {filename} FAILED: {e}')

    print(f'\nTotal: {len(FORMULAS) + len(HIGHLIGHTED)} formulas rendered to {OUT_DIR}')
