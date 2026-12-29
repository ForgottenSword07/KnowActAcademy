7. $\lim_{x \to +\infty} \left(\dfrac{1 + 2^x + 3^x}{3}\right)^{\frac{1}{x}}$（4 分）

---

## 五、计算题（共 3 题，每小题 4 分，共 12 分）

1. $\int \dfrac{1}{e^x + e^{-x}} \, dx$（4 分）

   解：$\int \dfrac{1}{e^x + e^{-x}} \, dx = \int \dfrac{e^x}{e^{2x} + 1} \, dx = \int \dfrac{d(e^x)}{e^{2x} + 1} = \arctan e^x + C$。

2. $\int x \cos x \, dx$（4 分）

   解：$\int x \cos x \, dx = \int x \, d(\sin x) = x \sin x + \int \sin x \, dx = -\cos x + x \sin x + C$。（原卷符号有误，正确为 $x \sin x + \cos x + C$。）

3. $\int \dfrac{1}{x^2 - 1} \, dx$（4 分）

---

## 六、定积分的应用（10 分）

星形线可以由直角坐标方程 $x^{\frac{2}{3}} + y^{\frac{2}{3}} = a^{\frac{2}{3}}\ (a > 0)$ 给出，也可以由参数方程 $\begin{cases} x = a \cos^3 t \\ y = a \sin^3 t \end{cases}\ (a > 0)$ 给出。

求星形线所围成的图形绕 $x$ 轴旋转所得的旋转体的体积。（6 分）

解：旋转体体积为

$2 \int_0^a \pi y^2 \, dx = 2\pi a^3 \int_{\frac{\pi}{2}}^0 \sin^6 t \cdot (-3)\cos^2 t \sin t \, dt = 6\pi a^3 \int_0^{\frac{\pi}{2}} \sin^7 t \cos^2 t \, dt$

$= -6\pi a^3 \int_0^{\frac{\pi}{2}} (1 - \cos^2 t)^3 \cos^2 t \, d(\cos t) = 6\pi a^3 \int_0^1 (u^2 - 3u^4 + 3u^6 - u^8) \, du$

$= 6\pi a^3 \left(\dfrac{1}{3}u^3 - \dfrac{3}{5}u^5 + \dfrac{3}{7}u^7 - \dfrac{1}{9}u^9\right)_0^1 = \dfrac{32}{105}\pi a^3$。
