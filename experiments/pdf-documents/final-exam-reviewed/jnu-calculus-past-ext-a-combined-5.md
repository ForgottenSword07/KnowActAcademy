$= \displaystyle\int \dfrac{1 + e^x - e^x}{1 + e^x}\,dx = \int 1\,dx - \int \dfrac{e^x\,dx}{1 + e^x} = x - \ln(1 + e^x) + C$

5. $\displaystyle\int \dfrac{1}{x^2 - 2x + 5}\,dx = \int \dfrac{1}{(x - 1)^2 + 2^2}\,dx = \dfrac{1}{2}\arctan\dfrac{x - 1}{2} + C$

## 六、定积分的应用（6 分，从下面两题中选做一题）

1. 求抛物线 $y^2 = 2x$ 与直线 $y = x - 4$ 所围成的图形的面积。
2. 计算由椭圆 $\dfrac{x^2}{a^2} + \dfrac{y^2}{b^2} = 1$ 所围成的图形绕 $x$ 轴旋转一周而成的旋转体的体积。

1. 先得到交点 $(2, -2)$，$(8, 4)$，使用对 $y$ 的积分。$\text{Area} = \displaystyle\int_{-2}^{4} \left(y + 4 - \dfrac{y^2}{2}\right)dy = 18$。

2. 体积 $= \displaystyle\int_{-a}^{a} \pi b^2 \left(1 - \dfrac{x^2}{a^2}\right)dx = \dfrac{4}{3}\pi ab^2$。

## 七、应用题（9 分）

要造一圆柱形的封闭储油罐，体积为 $V$，问底半径 $r$ 和高 $h$ 各等于多少时，才能使表面积最小？

表面积 $S = 2\pi(r^2 + rh) = 2\pi\left(r^2 + \dfrac{V}{\pi r}\right)$。求导，令其为零，得到 $r = \sqrt[3]{\dfrac{V}{2\pi}}$，这是唯一的极小值点，附近先减后增，这就是最小表面积时的底面半径。
