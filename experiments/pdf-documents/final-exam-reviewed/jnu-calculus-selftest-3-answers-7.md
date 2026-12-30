四、解：$\because D_1 : \begin{cases} 0 \le x \le a \\ x^2 \le y \le ax \end{cases}$，$D_2 : \begin{cases} a \le x \le 1 \\ ax \le y \le x^2 \end{cases}$

$V_1 = \pi\displaystyle\int_0^a \left[(ax)^2 - (x^2)^2\right]dx = \pi\int_0^a (a^2 x^2 - x^4)\,dx$

$V_2 = \pi\displaystyle\int_a^1 \left[(x^2)^2 - (ax)^2\right]dx = \pi\int_a^1 (x^4 - a^2 x^2)\,dx$

$\therefore V(a) = V_1 + V_2 = \pi\displaystyle\int_0^a (a^2 x^2 - x^4)\,dx + \pi\int_a^1 (x^4 - a^2 x^2)\,dx$

$= \pi\left.\left(a^2\dfrac{x^3}{3} - \dfrac{x^5}{5}\right)\right|_0^a + \pi\left.\left(\dfrac{x^5}{5} - a^2\dfrac{x^3}{3}\right)\right|_a^1 = \dfrac{4\pi}{15}a^5 - \dfrac{\pi}{3}a^2 + \dfrac{\pi}{5}$（5 分）

由 $\dfrac{dV(a)}{da} = \dfrac{4\pi}{3}a^4 - \dfrac{2\pi}{3}a$，令 $\dfrac{dV(a)}{da} = 0$ 得：$a = \dfrac{1}{\sqrt[3]{2}}$。（7 分）

又由 $\left.\dfrac{d^2 V(a)}{da^2}\right|_{a=\frac{1}{\sqrt[3]{2}}} = \left.\left(\dfrac{16\pi}{3}a^3 - \dfrac{2\pi}{3}\right)\right|_{a=\frac{1}{\sqrt[3]{2}}} = \dfrac{16\pi}{3} \cdot \dfrac{1}{2} - \dfrac{2\pi}{3} = \dfrac{6\pi}{3} > 0$

可见：当 $a = \dfrac{1}{\sqrt[3]{2}}$ 时，该旋转体的体积最小。（9 分）

五、证明：设 $g(x) = e^x$，则

$\dfrac{f(b) - f(a)}{g(b) - g(a)} = \dfrac{f'(\eta)}{g'(\eta)}$，即 $\dfrac{f(b) - f(a)}{e^b - e^a} = \dfrac{f'(\eta)}{e^{\eta}}$。（3 分）

又因为存在 $\xi \in (a, b)$，使得 $f(b) - f(a) = (b - a)f'(\xi)$，（4 分）

所以 $\dfrac{(b - a)f'(\xi)}{e^b - e^a} = \dfrac{f'(\eta)}{e^{\eta}}$，即结论成立。（6 分）

法二：先证明 $\exists \eta$，使得 $\dfrac{e^b - e^a}{b - a} \cdot e^{-\eta} = 1$，然后取 $\xi = \eta$。
