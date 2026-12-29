8. $\int_0^{\frac{\pi}{2}} \sqrt{1 - \sin 2x} \, dx$

   解：$\int_0^{\frac{\pi}{2}} \sqrt{1 - \sin 2x} \, dx = \int_0^{\frac{\pi}{2}} |\sin x - \cos x| \, dx = \int_0^{\frac{\pi}{4}} (\cos x - \sin x) \, dx + \int_{\frac{\pi}{4}}^{\frac{\pi}{2}} (\sin x - \cos x) \, dx$

   $= (\sin x + \cos x)\big|_0^{\frac{\pi}{4}} + (-\cos x - \sin x)\big|_{\frac{\pi}{4}}^{\frac{\pi}{2}} = 2(\sqrt{2} - 1)$.

9. $\int_0^{\ln 2} \sqrt{1 - e^{-2x}} \, dx$

   解：令 $t = \sqrt{1 - e^{-2x}}$，则 $x = -\dfrac{1}{2}\ln(1 - t^2)$，$dx = \dfrac{t}{1 - t^2} \, dt$，

   $\int_0^{\ln 2} \sqrt{1 - e^{-2x}} \, dx = \int_0^{\frac{1}{4}} \dfrac{t^2}{1 - t^2} \, dt = \int_0^{\frac{1}{4}} \left(-1 + \dfrac{1}{1 - t^2}\right) dt$

   $= -t - \dfrac{1}{2}\ln\left|\dfrac{t - 1}{t + 1}\right|\Big|_0^{\frac{1}{4}} = -\dfrac{1}{4} - \dfrac{1}{2}\ln\dfrac{3}{5}$.（注：上限 $x = \ln 2$ 时 $t = \frac{\sqrt{3}}{2}$，原卷误代为 $\frac{1}{4}$。）

10. $\int_0^1 \dfrac{\ln(1 + x)}{(2 - x)^2} \, dx$

    解：$\int_0^1 \dfrac{\ln(1 + x)}{(2 - x)^2} \, dx = \left.\dfrac{\ln(1 + x)}{2 - x}\right|_0^1 - \int_0^1 \dfrac{1}{(2 - x)(1 + x)} \, dx$

    $= \ln 2 - \dfrac{1}{3} \int_0^1 \left(\dfrac{1}{2 - x} + \dfrac{1}{1 + x}\right) dx = \ln 2 - \dfrac{1}{3}\ln\left|\dfrac{1 + x}{2 - x}\right|\Big|_0^1 = \dfrac{1}{3}\ln 2$.

---

## 四、解答题（共 2 小题，每小题 6 分，共 12 分）

1. 已知 $(1, 3)$ 是曲线 $y = x^3 + ax^2 + bx + c$ 的拐点，并且曲线在 $x = 2$ 处有极值，求出 $a, b, c$ 的值，并画出此曲线的图形。
