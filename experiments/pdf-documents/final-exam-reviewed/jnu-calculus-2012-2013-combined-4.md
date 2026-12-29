5. $\int \dfrac{\ln(1 + e^x)}{e^x} \, dx$

   解：

$\int \frac{\ln(1 + e^x)}{e^x} \, dx = -\int \ln(1 + e^x) \, d(e^{-x}) = -e^{-x}\ln(1 + e^x) + \int \frac{1}{1 + e^x} \, dx \\ = -e^{-x}\ln(1 + e^x) + \int \left(1 - \frac{e^x}{1 + e^x}\right) dx \\ = -e^{-x}\ln(1 + e^x) + x - \ln(1 + e^x) + C.$

6. $\int_0^{\frac{\pi}{4}} \tan^4 x \, dx$

   解：原函数为

$\int \tan^2 x (\sec^2 x - 1) \, dx = \int \tan^2 x \, d(\tan x) - \int (\sec^2 x - 1) \, dx = \frac{\tan^3 x}{3} - \tan x + x + C.$

   从而

$\int_0^{\frac{\pi}{4}} \tan^4 x \, dx = \frac{\pi}{4} - \frac{2}{3}.$

---

## 四、应用题（共 1 小题，共 10 分）

1. 设曲线 $y = ax^2\ (a > 0, x \ge 0)$ 与 $y = 1 - x^2$ 交于点 $A$，过坐标原点 $O$ 和点 $A$ 的直线与曲线 $y = ax^2$ 围成一平面图形，问 $a$ 为何值时，该图形绕 $x$ 轴旋转一周所得的旋转体的体积最大？

   解：由 $\begin{cases} y = ax^2 \\ y = 1 - x^2 \end{cases}$ 得 $A\left(\dfrac{1}{\sqrt{a + 1}}, \dfrac{a}{a + 1}\right)$，直线 $OA$ 的方程为 $y = \dfrac{a}{\sqrt{a + 1}} x$。

   旋转体体积为

$V(a) = \pi \int_0^{\frac{1}{\sqrt{a+1}}} \frac{a^2}{a + 1} x^2 \, dx - \pi \int_0^{\frac{1}{\sqrt{a+1}}} a^2 x^4 \, dx = \frac{2\pi}{15} \frac{a^2}{(a + 1)^{\frac{5}{2}}}.$
