$V'(a) = \frac{\pi}{15} \frac{a(a + 1)^{\frac{3}{2}}(4 - a)}{(a + 1)^5}.$

令 $V'(a) = 0$，得 $a = 4$。且当 $0 < a < 4$ 时，$V'(a) > 0$；当 $a > 4$ 时，$V'(a) < 0$。故 $V(a)$ 在 $a = 4$ 取得极大值。当 $a = 4$ 时，旋转体的体积最大。

---

## 五、证明题（以下两题任意选做一题，每题 6 分，共 6 分）

1. 设 $f(x)$ 在 $[0, 1]$ 上可导，且 $f(1) = 2 \int_0^{\frac{1}{2}} x f(x) \, dx$，证明：在 $(0, 1)$ 内至少存在一点 $\xi$，使得 $f'(\xi) = -\dfrac{f(\xi)}{\xi}$.

证明：令 $F(x) = x f(x)$，则 $F(1) = f(1) = 2 \int_0^{\frac{1}{2}} x f(x) \, dx$。

   由积分中值定理知，至少存在一点 $\eta \in \left[0, \frac{1}{2}\right]$，使得

$2 \int_0^{\frac{1}{2}} x f(x) \, dx = 2 \eta f(\eta) \cdot \frac{1}{2} = \eta f(\eta) = F(\eta).$

   则 $F(x)$ 在 $[\eta, 1] \subset [0, 1]$ 上满足罗尔定理的所有条件，由罗尔定理知，在 $(\eta, 1) \subset (0, 1)$ 内至少存在一点 $\xi$，使得 $F'(\xi) = \xi f'(\xi) + f(\xi) = 0$，即

$f'(\xi) = -\frac{f(\xi)}{\xi}.$

2. 设 $p, q, r, x, y, z$ 都是正数，且 $p + q + r = x + y + z$，求证：$p^p q^q r^r \ge x^p y^q z^r$.

   证明：原不等式等价于 $\dfrac{p \ln \frac{x}{p} + q \ln \frac{y}{q} + r \ln \frac{z}{r}}{p + q + r} \le 0$，由 Jensen 不等式得到

$\frac{p \ln \frac{x}{p} + q \ln \frac{y}{q} + r \ln \frac{z}{r}}{p + q + r} \le \ln \frac{x + y + z}{p + q + r} = 0.$
