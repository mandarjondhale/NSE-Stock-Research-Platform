import requests
from bs4 import BeautifulSoup


def _parse_screener_table(table) -> tuple[list[str], dict[str, list[float | None]]]:
    """
    Parse a Screener.in financial table into (column_headers, {row_label: [values]}).
    Column headers exclude the first label column.
    """
    headers = [th.text.strip() for th in table.find_all("th")]
    col_headers = headers[1:] if len(headers) > 1 else []
    rows = {}

    for tr in table.find_all("tr"):
        tds = [td.text.strip() for td in tr.find_all("td")]
        if not tds:
            continue
        label = tds[0].replace("\xa0", " ").replace("+", "").strip().lower()
        if not label:
            continue
        vals = []
        for val in tds[1:]:
            clean_val = val.replace(",", "").replace("%", "").strip()
            try:
                vals.append(float(clean_val))
            except ValueError:
                vals.append(None)
        rows[label] = vals

    return col_headers, rows


def _find_row(rows: dict[str, list], *prefixes: str) -> list:
    """Return the first row whose label starts with any of the given prefixes."""
    for prefix in prefixes:
        p = prefix.lower()
        for label, vals in rows.items():
            if label.startswith(p):
                return vals
    return []


def _annual_indices(col_headers: list[str]) -> list[tuple[str, int]]:
    """
    Return [(header, idx), ...] for annual period columns (e.g. 'Mar 2024', 'Dec 2024'),
    newest first. Excludes 'TTM' and mid-year columns if annuals exist.
    """
    annual = [
        (h, i) for i, h in enumerate(col_headers)
        if h != "TTM" and (h.startswith("Mar ") or h.startswith("Dec "))
    ]
    if not annual:
        annual = [(h, i) for i, h in enumerate(col_headers) if h != "TTM"]
    # Reverse so newest period is index 0
    return list(reversed(annual))


def get_screener_fundamentals(ticker: str) -> dict:
    """
    Scrapes company metadata, top ratio grid, and multi-year financial statement
    tables from Screener.in.
    """
    clean_ticker = ticker.replace(".NS", "").replace(".BO", "")
    url = f"https://www.screener.in/company/{clean_ticker}/consolidated/"

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
    }

    def _has_top_ratios(html_text: str) -> bool:
        s = BeautifulSoup(html_text, "html.parser")
        ul = s.find("ul", id="top-ratios")
        if not ul:
            return False
        populated = 0
        for li in ul.find_all("li"):
            val_elem = li.find("span", class_="number")
            if val_elem and val_elem.text.strip():
                populated += 1
        return populated >= 2

    try:
        response = requests.get(url, headers=headers, timeout=8)

        # Fallback to standalone if consolidated page doesn't exist OR has empty top-ratios
        if response.status_code != 200 or not _has_top_ratios(response.text):
            standalone_url = f"https://www.screener.in/company/{clean_ticker}/"
            standalone_resp = requests.get(standalone_url, headers=headers, timeout=8)
            if standalone_resp.status_code == 200:
                response = standalone_resp

        if response.status_code != 200:
            return {}

        soup = BeautifulSoup(response.text, "html.parser")
        metrics = {}

        def clean_label(text):
            return text.replace("\xa0", " ").replace("+", "").strip().lower()

        # 0. Company name, sector, and industry
        h1 = soup.find("h1")
        if h1 and h1.text.strip():
            metrics["company_name"] = h1.text.strip()

        peers_sec = soup.find("section", id="peers")
        if peers_sec:
            sub = peers_sec.find("p", class_="sub")
            if sub:
                lines = [ln.strip() for ln in sub.text.splitlines() if ln.strip()]
                if len(lines) >= 1:
                    metrics["sector"] = lines[0]
                if len(lines) >= 2:
                    metrics["industry"] = lines[1]

        # 1. Parse top ratios UL
        ratios_ul = soup.find("ul", id="top-ratios")
        if ratios_ul:
            for li in ratios_ul.find_all("li"):
                name_elem = li.find("span", class_="name")
                value_elem = li.find("span", class_="number")
                if name_elem and value_elem:
                    name = clean_label(name_elem.text)
                    val_str = (
                        value_elem.text.strip()
                        .replace(",", "")
                        .replace("₹", "")
                        .replace("%", "")
                        .replace("Cr.", "")
                        .strip()
                    )
                    try:
                        val = float(val_str)
                        # Screener reports Market Cap in Cr; convert to raw INR to match yFinance
                        if name == "market cap":
                            val = val * 1e7
                        metrics[name] = val
                    except ValueError:
                        pass

        # 2. Add P/B mathematical fallback if not present
        if "current price" in metrics and "book value" in metrics and metrics["book value"] > 0:
            metrics["pb_ratio_calculated"] = round(metrics["current price"] / metrics["book value"], 2)

        # Helper to find row values in a table by row label
        def find_row_in_table(table, label):
            _, rows = _parse_screener_table(table)
            return _find_row(rows, label)

        tables = soup.find_all("table")

        # 3. Parse Sales & Profit Growth tables
        for table in tables:
            t_headers = [th.text.strip() for th in table.find_all("th")]
            if t_headers and "Compounded Sales Growth" in t_headers[0]:
                row_vals = find_row_in_table(table, "ttm")
                if row_vals:
                    metrics["sales_growth_yoy"] = row_vals[0]
            if t_headers and "Compounded Profit Growth" in t_headers[0]:
                row_vals = find_row_in_table(table, "ttm")
                if row_vals:
                    metrics["profit_growth_yoy"] = row_vals[0]

        # 4. Parse Profit & Loss section
        pl_sec = soup.find("section", id="profit-loss")
        pl_data = {}
        if pl_sec and pl_sec.find("table"):
            pl_cols, pl_rows = _parse_screener_table(pl_sec.find("table"))
            pl_annual = _annual_indices(pl_cols)

            sales_row = _find_row(pl_rows, "sales", "revenue")
            opm_row = _find_row(pl_rows, "opm", "financing margin")
            op_profit_row = _find_row(pl_rows, "operating profit", "financing profit")
            net_profit_row = _find_row(pl_rows, "net profit")
            eps_row = _find_row(pl_rows, "eps in rs")

            if opm_row:
                metrics["opm_margin"] = next((x for x in reversed(opm_row) if x is not None), None)
            if eps_row:
                metrics["eps"] = next((x for x in reversed(eps_row) if x is not None), None)
            if sales_row and net_profit_row:
                latest_sales = next((x for x in reversed(sales_row) if x is not None), None)
                latest_profit = next((x for x in reversed(net_profit_row) if x is not None), None)
                if latest_sales is not None:
                    metrics["latest_sales"] = latest_sales
                if latest_sales and latest_profit:
                    metrics["net_margin"] = round((latest_profit / latest_sales) * 100, 2)

            for period, idx in pl_annual:
                pl_data[period] = {
                    "sales": sales_row[idx] if idx < len(sales_row) else None,
                    "operating_profit": op_profit_row[idx] if idx < len(op_profit_row) else None,
                    "opm_pct": opm_row[idx] if idx < len(opm_row) else None,
                    "net_profit": net_profit_row[idx] if idx < len(net_profit_row) else None,
                    "eps": eps_row[idx] if idx < len(eps_row) else None,
                }

        # 5. Parse Balance Sheet section
        bs_sec = soup.find("section", id="balance-sheet")
        bs_data = {}
        if bs_sec and bs_sec.find("table"):
            bs_cols, bs_rows = _parse_screener_table(bs_sec.find("table"))
            bs_annual = _annual_indices(bs_cols)

            borrowings = _find_row(bs_rows, "borrowing")
            reserves = _find_row(bs_rows, "reserves")
            share_capital = _find_row(bs_rows, "equity capital", "share capital")
            other_assets_row = _find_row(bs_rows, "other assets")
            other_liab_row = _find_row(bs_rows, "other liabilities")
            total_assets_row = _find_row(bs_rows, "total assets")

            if other_assets_row:
                metrics["other_assets"] = next((x for x in reversed(other_assets_row) if x is not None), 0)
            if other_liab_row:
                metrics["other_liabilities"] = next((x for x in reversed(other_liab_row) if x is not None), 0)

            if borrowings and reserves and share_capital:
                latest_borrowings = next((x for x in reversed(borrowings) if x is not None), 0)
                latest_reserves = next((x for x in reversed(reserves) if x is not None), 0)
                latest_capital = next((x for x in reversed(share_capital) if x is not None), 0)
                metrics["latest_borrowings"] = latest_borrowings
                equity = latest_reserves + latest_capital
                if equity > 0:
                    metrics["debt_to_equity"] = round(latest_borrowings / equity, 2)

            for period, idx in bs_annual:
                eq_cap = share_capital[idx] if idx < len(share_capital) else None
                res = reserves[idx] if idx < len(reserves) else None
                bs_data[period] = {
                    "borrowings": borrowings[idx] if idx < len(borrowings) else None,
                    "equity_capital": eq_cap,
                    "reserves": res,
                    "equity": ((eq_cap or 0) + (res or 0)) if (eq_cap is not None or res is not None) else None,
                    "other_assets": other_assets_row[idx] if idx < len(other_assets_row) else None,
                    "other_liabilities": other_liab_row[idx] if idx < len(other_liab_row) else None,
                    "total_assets": total_assets_row[idx] if idx < len(total_assets_row) else None,
                }

        # 6. Parse Cash Flow section
        cf_sec = soup.find("section", id="cash-flow")
        cf_data = {}
        if cf_sec and cf_sec.find("table"):
            cf_cols, cf_rows = _parse_screener_table(cf_sec.find("table"))
            cf_annual = _annual_indices(cf_cols)

            cfo_row = _find_row(cf_rows, "cash from operating activity")
            fcf_row = _find_row(cf_rows, "free cash flow")
            if fcf_row:
                metrics["free_cash_flow"] = next((x for x in reversed(fcf_row) if x is not None), None)

            for period, idx in cf_annual:
                cf_data[period] = {
                    "cfo": cfo_row[idx] if idx < len(cfo_row) else None,
                    "fcf": fcf_row[idx] if idx < len(fcf_row) else None,
                }

        metrics["statements"] = {
            "pl": pl_data,
            "bs": bs_data,
            "cf": cf_data,
        }

        return metrics

    except Exception as e:
        print(f"Screener fetch error for {clean_ticker}: {e}")
        return {}
