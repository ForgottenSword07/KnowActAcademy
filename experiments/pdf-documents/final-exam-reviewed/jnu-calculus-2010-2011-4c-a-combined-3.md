1. $\displaystyle\lim_{x \to -\infty} \left(\sqrt{x^2 + x + 1} - \sqrt{x^2 - x + 1}\right) = 1$（原卷首行误印为 $1$，见下方方法 2 正确结果 $-1$）（5 分）

方法 1：分子有理化。

方法 2：中值定理 $\displaystyle\lim_{x \to -\infty} \left(\sqrt{x^2 + x + 1} - \sqrt{x^2 - x + 1}\right) = \lim \dfrac{2x}{2\sqrt{\xi}} = -1$。

方法 3：泰勒公式。

2. $\displaystyle\lim_{x \to 0} \dfrac{\ln(1 + x^4) + \cos x - e^{-\frac{x^2}{2}}}{\sin^4 x}$（5 分）

利用泰勒展开，分子 $= x^4 + 1 - \dfrac{x^2}{2} + \dfrac{x^4}{24} - \left(1 - \dfrac{x^2}{2} + \dfrac{x^4}{8}\right) + o(x^4)$，因此极限

$= \dfrac{11}{12}$

3. $\displaystyle\lim_{x \to 0} \left(\dfrac{1}{x} - \dfrac{1}{\sin x}\right)$（5 分）

泰勒公式，有 $\sin x - x = o(x^2)$，因此极限为 $0$。

4. $\displaystyle\lim_{n \to \infty} \sum_{k=1}^{n} \dfrac{1}{\sqrt[4]{n^4 + kn}}$（5 分）

$\dfrac{n}{\sqrt[4]{n^4 + n^2}} = \sum_{1 \le k \le n} \dfrac{1}{\sqrt[4]{n^4 + n^2}} \le \sum_{k=1}^{n} \dfrac{1}{\sqrt[4]{n^4 + kn}} \le \sum_{1 \le k \le n} \dfrac{1}{n} = 1$

因此极限为 $1$。

## 五、积分计算题（共 3 题，每小题 5 分，共 15 分）

1. $\displaystyle\int \dfrac{1}{e^x + e^{-x}}\,dx = \int \dfrac{e^x}{e^{2x} + 1}\,dx = \int \dfrac{de^x}{e^{2x} + 1} = \arctan e^x + C$

2. $\displaystyle\int_0^{\pi} x \cos x\,dx = \int_0^{\pi} x\,d\sin x = \left. x\sin x \right|_0^{\pi} - \int_0^{\pi} \sin x\,dx = -2$

3. $\displaystyle\int \dfrac{1}{x^2 - 1}\,dx = \dfrac{1}{2}\int \left(\dfrac{1}{1 - x} + \dfrac{1}{1 + x}\right)dx = \dfrac{1}{2}\ln\left|\dfrac{1 - x}{1 + x}\right| + C$（原卷手误，正确分解为 $\dfrac{1}{2}\int \left(\dfrac{1}{x - 1} - \dfrac{1}{x + 1}\right)dx = \dfrac{1}{2}\ln\left|\dfrac{x - 1}{x + 1}\right| + C$）

## 六、应用题（9 分，从下面两题中任选做一题）
