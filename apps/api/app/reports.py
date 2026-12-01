import csv
import io
import math
from datetime import timezone
from statistics import mean
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from xlsxwriter import Workbook

FIELDS = {
    "soil_moisture": ("soil_valid", "Soil moisture (%)"),
    "air_temperature": ("air_valid", "Air temperature (°C)"),
    "air_humidity": ("air_valid", "Air humidity (%)"),
    "water_temperature": ("water_temperature_valid", "Water temperature (°C)"),
    "water_level": ("water_level_valid", "Tank level (%)"),
    "light_intensity": ("light_valid", "Light (lx)"),
    "ph": ("ph_valid", "pH"),
}
REPORT_LIMIT = 2000


def utc_timestamp(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def rows_for(readings):
    for reading in readings:
        sensors = reading.payload.get("sensors", {})
        values = []
        for name, (flag, _) in FIELDS.items():
            value = sensors.get(name)
            values.append(value if sensors.get(flag) is True and type(value) in (int, float)
                          and math.isfinite(value) else None)
        yield (utc_timestamp(reading.received_at), *values)


def csv_report(rows):
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(["received_at", *FIELDS])
    writer.writerows((timestamp.isoformat(), *values) for timestamp, *values in rows)
    return output.getvalue()


def excel_report(rows):
    output = io.BytesIO()
    with Workbook(output, {"in_memory": True}) as workbook:
        sheet = workbook.add_worksheet("Telemetry")
        header = workbook.add_format({"bold": True, "bg_color": "#103B2B", "font_color": "#FFFFFF"})
        date = workbook.add_format({"num_format": "yyyy-mm-dd hh:mm:ss"})
        columns = ["Received at (UTC)", *(label for _, label in FIELDS.values())]
        sheet.write_row(0, 0, columns, header)
        sheet.freeze_panes(1, 1)
        sheet.set_column(0, len(columns) - 1, 24)
        for index, (timestamp, *values) in enumerate(rows, start=1):
            sheet.write_datetime(index, 0, timestamp.replace(tzinfo=None), date)
            sheet.write_row(index, 1, values)
        sheet.autofilter(0, 0, len(rows), len(columns) - 1)
    return output.getvalue()


def pdf_report(rows, device_id, truncated):
    output = io.BytesIO()
    styles = getSampleStyleSheet()
    content = [
        Paragraph("SIQAYA telemetry summary", styles["Title"]),
        Paragraph(f"Device <b>{escape(device_id)}</b> · {len(rows):,} readings", styles["Normal"]),
    ]
    if rows:
        first, last = rows[-1][0], rows[0][0]
        content.append(Paragraph(f"{first:%Y-%m-%d %H:%M:%S} to {last:%Y-%m-%d %H:%M:%S} UTC",
                                 styles["Normal"]))
    if truncated:
        content.append(Paragraph(f"Summary covers the {REPORT_LIMIT:,} most recent matching readings.",
                                 styles["Normal"]))
    content.append(Spacer(1, 18))
    table_rows = [["Sensor", "Valid readings", "Minimum", "Average", "Maximum"]]
    for column, (_, label) in enumerate(FIELDS.values(), start=1):
        values = [row[column] for row in rows if row[column] is not None]
        statistics = [f"{stat(values):.2f}" for stat in (min, mean, max)] if values else ["—"] * 3
        table_rows.append([label, str(len(values)), *statistics])
    table = Table(table_rows, repeatRows=1, hAlign="LEFT", colWidths=[154, 86, 69, 69, 69])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#103B2B")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#EFF4F0")]),
        ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    content.append(table)
    SimpleDocTemplate(output, title="SIQAYA telemetry summary").build(content)
    return output.getvalue()
