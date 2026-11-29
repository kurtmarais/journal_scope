"""Small samples in the layout of each reference list."""

from pathlib import Path

from openpyxl import Workbook

def crest_xlsx(path: Path) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.append(["DHET-approved journals 2026"])
    ws.append(["Journal", "Publisher", "ISSN", "eISSN", "Journal ID", "Status", "Reason"])
    ws.append(["Journal of Biomedical Informatics", "Elsevier", "1532-0464", "1532-0480", "JNL_014249", "Eligible for subsidy", None])
    ws.append(["Journal of Biomedical Informatics: X", "Academic Press", "2590-177X", None, "JNL_024590", "Discontinued",
               "The journal ceased publication in 2021."])
    wb.save(path)
    return path.read_bytes()


def sanlic_xlsx(path: Path) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.append(["Note: indicative only"])
    ws.append(["Journal Title", "eISSN", "hybrid_gold_oa", "Included in R&P agreement", "Explanation if not included", "Subject", "Publisher"])
    ws.append(["Journal of Biomedical Informatics", "1532-0464", "Hybrid", "Y", None, None, "ELSEVIER"])
    ws.append(["JMIR Medical Informatics", "2291-9694", "Gold", "N", "Not part of any agreement", None, "JMIR"])
    wb.save(path)
    return path.read_bytes()


def get_bytes_for(tmp: Path):
    crest = crest_xlsx(tmp / "c.xlsx")
    sanl = sanlic_xlsx(tmp / "s.xlsx")
    pages = {
        "https://sanlic.ac.za/read-and-publish-agreements/":
            b'<a href="https://sanlic.ac.za/wp-content/uploads/2026/03/Alphabetical-RP-Journal-Title-List_2026.xlsx">x</a>',
        "https://sanlic.ac.za/wp-content/uploads/2026/03/Alphabetical-RP-Journal-Title-List_2026.xlsx": sanl,
        "https://db.crest.sun.ac.za/zapublications/":
            b'<a href="https://db.crest.sun.ac.za/zapublications/downloadfile/downloadable_journal_master_list_20260811.xlsx">Download</a>',
        "https://db.crest.sun.ac.za/zapublications/downloadfile/downloadable_journal_master_list_20260811.xlsx": crest,
    }
    return lambda url: pages[url]


def sjr_rows():
    """What the desktop server hands the phone-list upload: SCImago's list (here, the sample)."""
    from app.sources import sjr
    year, rows = sjr.parse_csv((Path(__file__).parent / "fixtures" / "scimagojr_sample.csv").read_bytes())
    return f"SJR {year}", sjr.DOWNLOAD, rows


def scopus_workbook(path: Path) -> Path:
    """A Scopus source-list workbook with a discontinued-titles sheet (layout as Elsevier's)."""
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.title = "Scopus Sources Oct. 2026"
    ws.append(["Sourcerecord ID", "Source Title", "Print-ISSN", "E-ISSN", "Active or Inactive"])
    ws.append([23571, "Journal of Biomedical Informatics", "15320464", "15320480", "Active"])
    d = wb.create_sheet("Discontinued titles Oct. 2026")
    d.append(["Discontinued titles from Scopus"])
    d.append([])
    d.append(["Sourcerecord ID", "Source Title", "Print-ISSN", "E-ISSN", "Publisher", "Discontinued in Scopus", "Reason for discontinuation"])
    d.append([99001, "South African Journal of Things", "00000019", None, "Things Press", "2023", "Publication Concerns"])
    d.append([99002, "Journal of Outlier Performance", "00000035", None, "Fast Press", "2024-06", "Outlier performance"])
    wb.save(path)
    return path


def scopus_policy_page() -> str:
    return ('<html><body><a href="https://downloads.ctfassets.net/x/y/z/ext_list_Oct_2026.xlsx">Download the Scopus source list</a>'
            '<a href="/other.pdf">x</a></body></html>')


def flag_rows():
    """What the desktop server hands the phone-list upload: the two warning lists (here, the samples)."""
    import tempfile
    from app.sources import watchlists
    tmp = Path(tempfile.mkdtemp())
    sheet, disc = watchlists.parse_discontinued(scopus_workbook(tmp / "s.xlsx"))
    hij = watchlists.parse_hijacked((Path(__file__).parent / "fixtures" / "hijacked_journals.csv").read_text())
    return "2 discontinued, 4 hijacked", "test", watchlists.phone_rows(disc, hij, sheet)
