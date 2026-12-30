解得 $x_0 = 1$。因此切线方程为 $y + 2x - 3 = 0$。（7 分）

7. 解：对任意 $\varepsilon \in (0, 1)$，

$\displaystyle\int_{\varepsilon}^{1} \dfrac{dx}{x^q} = \begin{cases} \left.\ln x\right|_{\varepsilon}^{1} = -\ln\varepsilon, & q = 1 \\ \left.\dfrac{1}{1 - q}x^{1 - q}\right|_{\varepsilon}^{1} = \dfrac{1}{1 - q}(1 - \varepsilon^{1 - q}), & q \ne 1 \end{cases}$（3 分）

因此

$\displaystyle\lim_{\varepsilon \to 0^+} \int_{\varepsilon}^{1} \dfrac{dx}{x^q} = \begin{cases} \dfrac{1}{1 - q}, & q < 1 \\ +\infty, & q \ge 1 \end{cases}$（6 分）

即 $q \ge 1$ 发散，当 $q < 1$ 时收敛，其值为 $\dfrac{1}{1 - q}$。（7 分）

四、1. 解：建立如图所示的坐标。在任一小区间 $[x, x + dx]$ 上的一薄液体的重力为

![贮水桶液层抽水示意图](pdf:422,290,515,455)

$g\rho\pi r^2\,dx$（KN）（3 分）

这薄层液体吸出桶外所做的功（功元素）为 $dW = g\rho\pi r^2 x\,dx$（5 分）

所求的功为 $W = \displaystyle\int_0^h g\rho\pi r^2 x\,dx = \left.\dfrac{1}{2}g\rho\pi r^2 x^2\right|_0^h = \dfrac{1}{2}g\rho\pi r^2 h^2$（KN）。（8 分）

2. 解：设底面半径为 $r$，则高为 $\dfrac{V}{\pi r^2}$，表面积为

$S = 2\pi r^2 + 2\pi r \cdot \dfrac{V}{\pi r^2} = 2\pi r^2 + \dfrac{2V}{r},\ r > 0$（3 分）

令 $S' = 4\pi r - \dfrac{2V}{r^2} = 0$ 得 $r = \sqrt[3]{\dfrac{V}{2\pi}}$（5 分）

又 $\left. S'' \right|_{r=\sqrt[3]{\frac{V}{2\pi}}} = \left.\left(4\pi + \dfrac{4V}{r^3}\right)\right|_{r=\sqrt[3]{\frac{V}{2\pi}}} > 0$，因此当 $r = \sqrt[3]{\dfrac{V}{2\pi}}$ 时 $S$ 取最小（7 分）

即当底面半径为 $\sqrt[3]{\dfrac{V}{2\pi}}$，高为 $\sqrt[3]{\dfrac{4V}{\pi}}$ 时所用的材料最少。（8 分）

五、证明：(1) $F'(x) = f(x) + \dfrac{1}{f(x)} \ge 2\sqrt{f(x) \cdot \dfrac{1}{f(x)}} = 2$。（2 分）

(2) $F(x)$ 在 $[a, b]$ 上连续，且

$F(a) \cdot F(b) = \displaystyle\int_b^a \dfrac{dt}{f(t)} \int_a^b f(t)\,dt = -\int_a^b \dfrac{dt}{f(t)} \int_a^b f(t)\,dt < 0$
